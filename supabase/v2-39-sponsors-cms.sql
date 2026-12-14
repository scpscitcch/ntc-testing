-- v2-39: Sponsors CMS upgrade (compressed PNG/JPG/WebP logo support, no SVG, reorder RPC, private writes)
-- Idempotent. Run on ntc-test only.

-- 1. Enforce strict non-SVG logo check & keep public.sponsors locked down via RLS + SECURITY DEFINER RPCs
alter table public.sponsors enable row level security;
revoke all on table public.sponsors from anon, authenticated;

alter table public.sponsors drop constraint if exists sponsors_logo_check;
alter table public.sponsors
  add constraint sponsors_logo_check
  check (
    logo_url is null
    or logo_url = ''
    or (
      logo_url ~ '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$'
      and pg_catalog.length(logo_url) <= 250000
    )
    or (
      logo_url ~* '^https?://'
      and logo_url !~* '\.svg([?#]|$)'
      and pg_catalog.length(logo_url) <= 500
    )
  );

-- 2. Update admin_cms_save() preserving all other CMS types while supporting compressed PNG/JPG/WebP sponsor logos
create or replace function public.admin_cms_save(t uuid, p_kind text, p_id uuid, p_data jsonb)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  rid pg_catalog.uuid := coalesce(p_id, pg_catalog.gen_random_uuid());
  v_sname pg_catalog.text;
  v_stier pg_catalog.text;
  v_slogo pg_catalog.text;
  v_sweb pg_catalog.text;
  v_sorder pg_catalog.int4;
begin
  perform public.admin_check(t, array['cms_editor']);

  if p_kind = 'schedule' then
    if pg_catalog.length(trim(p_data->>'title')) not between 2 and 160
       or coalesce(pg_catalog.length(trim(p_data->>'day')), 0) > 80 then
      raise exception 'Enter a schedule day and title';
    end if;
    insert into public.schedule_slots(id, day, starts_at, ends_at, title, room, event_slug, status, sort_order, visible, updated_at)
    values (
      rid,
      trim(p_data->>'day'),
      pg_catalog.left(coalesce(p_data->>'starts_at', ''), 30),
      pg_catalog.left(coalesce(p_data->>'ends_at', ''), 30),
      trim(p_data->>'title'),
      pg_catalog.left(coalesce(p_data->>'room', ''), 100),
      nullif(p_data->>'event_slug', ''),
      coalesce(p_data->>'status', 'upcoming'),
      coalesce((p_data->>'sort_order')::pg_catalog.int4, 0),
      coalesce((p_data->>'visible')::pg_catalog.bool, true),
      pg_catalog.now()
    )
    on conflict (id) do update
      set day = excluded.day,
          starts_at = excluded.starts_at,
          ends_at = excluded.ends_at,
          title = excluded.title,
          room = excluded.room,
          event_slug = excluded.event_slug,
          status = excluded.status,
          sort_order = excluded.sort_order,
          visible = excluded.visible,
          updated_at = pg_catalog.now();

  elsif p_kind = 'sponsor' then
    v_sname := pg_catalog.btrim(coalesce(p_data->>'name', ''));
    if pg_catalog.length(v_sname) not between 1 and 120 then
      raise exception 'Enter a sponsor name (1–120 characters)';
    end if;

    v_stier := coalesce(nullif(pg_catalog.btrim(coalesce(p_data->>'tier', '')), ''), 'Gold');
    if v_stier not in ('Title', 'Gold', 'Media', 'Club Partner') then
      v_stier := 'Gold';
    end if;

    v_slogo := pg_catalog.btrim(coalesce(p_data->>'logo_url', ''));
    if v_slogo = '' then
      raise exception 'Upload a sponsor logo image (PNG, JPG, or WebP)';
    end if;
    if v_slogo ~* 'data:image/svg\+xml|\.svg([?#]|$)' then
      raise exception 'Only PNG, JPG, and WebP logos are allowed (SVG is not allowed)';
    end if;
    if not (
      (v_slogo ~ '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$' and pg_catalog.length(v_slogo) <= 250000)
      or (v_slogo ~* '^https?://' and pg_catalog.length(v_slogo) <= 500)
    ) then
      raise exception 'Sponsor logo must be a compressed PNG, JPG, or WebP image (max ~180 KB)';
    end if;

    v_sweb := pg_catalog.left(pg_catalog.btrim(coalesce(p_data->>'website_url', '')), 500);
    if v_sweb <> '' and v_sweb !~* '^https?://' then
      raise exception 'Sponsor website URL must start with http:// or https://';
    end if;

    if (p_data ? 'sort_order') and nullif(pg_catalog.btrim(coalesce(p_data->>'sort_order', '')), '') is not null then
      v_sorder := (p_data->>'sort_order')::pg_catalog.int4;
    elsif p_id is not null then
      select sort_order into v_sorder from public.sponsors where id = p_id;
    end if;
    if v_sorder is null then
      select coalesce(pg_catalog.max(sort_order), -1) + 1 into v_sorder from public.sponsors;
    end if;

    insert into public.sponsors(id, name, tier, logo_url, website_url, sort_order, active, updated_at)
    values (
      rid,
      v_sname,
      v_stier,
      v_slogo,
      v_sweb,
      v_sorder,
      coalesce((p_data->>'active')::pg_catalog.bool, true),
      pg_catalog.now()
    )
    on conflict (id) do update
      set name = excluded.name,
          tier = excluded.tier,
          logo_url = excluded.logo_url,
          website_url = excluded.website_url,
          sort_order = excluded.sort_order,
          active = excluded.active,
          updated_at = pg_catalog.now();

  elsif p_kind = 'faq' then
    insert into public.faqs(id, category, question, answer, sort_order, active, updated_at)
    values (
      rid,
      trim(p_data->>'category'),
      trim(p_data->>'question'),
      trim(p_data->>'answer'),
      coalesce((p_data->>'sort_order')::pg_catalog.int4, 0),
      coalesce((p_data->>'active')::pg_catalog.bool, true),
      pg_catalog.now()
    )
    on conflict (id) do update
      set category = excluded.category,
          question = excluded.question,
          answer = excluded.answer,
          sort_order = excluded.sort_order,
          active = excluded.active,
          updated_at = pg_catalog.now();

  elsif p_kind = 'notice' then
    insert into public.notices(id, title, summary, file_url, publish_at, pinned, active, updated_at)
    values (
      rid,
      trim(p_data->>'title'),
      pg_catalog.left(coalesce(p_data->>'summary', ''), 1000),
      pg_catalog.left(coalesce(p_data->>'file_url', ''), 500),
      coalesce(nullif(p_data->>'publish_at', '')::pg_catalog.timestamptz, pg_catalog.now()),
      coalesce((p_data->>'pinned')::pg_catalog.bool, false),
      coalesce((p_data->>'active')::pg_catalog.bool, true),
      pg_catalog.now()
    )
    on conflict (id) do update
      set title = excluded.title,
          summary = excluded.summary,
          file_url = excluded.file_url,
          publish_at = excluded.publish_at,
          pinned = excluded.pinned,
          active = excluded.active,
          updated_at = pg_catalog.now();

  elsif p_kind = 'site_content' then
    update public.site_content
    set organizers = coalesce(p_data->'organizers', '[]'),
        contact_phone = pg_catalog.left(coalesce(p_data->>'contact_phone', ''), 60),
        contact_email = pg_catalog.left(coalesce(p_data->>'contact_email', ''), 200),
        social_links = coalesce(p_data->'social_links', '[]'),
        venue_name = pg_catalog.left(coalesce(p_data->>'venue_name', ''), 150),
        venue_address = pg_catalog.left(coalesce(p_data->>'venue_address', ''), 500),
        venue_url = pg_catalog.left(coalesce(p_data->>'venue_url', ''), 500),
        updated_at = pg_catalog.now()
    where id = true;

  elsif p_kind = 'segment' then
    update public.events
    set description = pg_catalog.left(coalesce(p_data->>'description', ''), 4000),
        rulebook_url = pg_catalog.left(coalesce(p_data->>'rulebook_url', ''), 500),
        prize_breakdown = pg_catalog.left(coalesce(p_data->>'prize_breakdown', ''), 2000),
        room_number = pg_catalog.left(coalesce(p_data->>'room_number', ''), 100),
        schedule_slot_id = nullif(p_data->>'schedule_slot_id', '')::pg_catalog.uuid
    where slug = p_data->>'slug';
    if not found then raise exception 'Segment not found'; end if;

  else
    raise exception 'Invalid CMS content type';
  end if;

  return rid;
end $function$;

-- 3. Dedicated sponsor reorder RPC (requires website-editing rights: cms_editor or super_admin)
create or replace function public.admin_sponsor_reorder(t uuid, p_ids uuid[])
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  perform public.admin_check(t, array['cms_editor']);
  if p_ids is null or pg_catalog.array_length(p_ids, 1) is null then
    return;
  end if;
  update public.sponsors s
  set sort_order = q.ord - 1,
      updated_at = pg_catalog.now()
  from pg_catalog.unnest(p_ids) with ordinality as q(id, ord)
  where s.id = q.id;
end $function$;

revoke all on function public.admin_sponsor_reorder(uuid, uuid[]) from public;
grant execute on function public.admin_sponsor_reorder(uuid, uuid[]) to anon, authenticated;
