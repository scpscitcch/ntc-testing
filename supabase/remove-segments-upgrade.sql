-- Remove Digital Art Display, Tech Crack and Chrome Dino Run segments.
-- Idempotent migration; safe to re-run. Run in the Supabase SQL Editor after
-- schema.sql and admin.sql / admin-upgrade.sql.
--
-- Schedule slots are deleted first (schedule_slots.event_slug is ON DELETE SET NULL,
-- so deleting events alone would leave orphan titled slots on the schedule page).
-- Events are then closed, and deleted only when nothing references them: a segment
-- with existing registrations or walk-ins stays as a closed row (is_open = false,
-- results_public = false) so payment, gate-pass and certificate data is preserved,
-- while the website blocklist (BLOCKED_EVENTS in src/js/core/data.js) hides it.

begin;
update public.events set is_open=false, results_public=false
 where slug in ('digital-art-display','tech-crack','chrome-dino-run');
delete from public.schedule_slots
 where event_slug in ('digital-art-display','tech-crack','chrome-dino-run')
    or title in ('Digital Art Display','Tech Crack','Chrome Dino Run');
delete from public.events e
 where e.slug in ('digital-art-display','tech-crack','chrome-dino-run')
   and not exists (select 1 from public.registrations r where r.event_slug=e.slug)
   and not exists (select 1 from public.walk_in_registrations w where w.event_slug=e.slug);
commit;

-- Verify: expect no rows, or is_open=false rows that still hold registrations.
-- select slug, is_open, results_public from public.events
--  where slug in ('digital-art-display','tech-crack','chrome-dino-run');
