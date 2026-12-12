-- v2.6 (12 Dec 2026): six segments taken off the carnival are HIDDEN, never deleted.
-- To bring one back: update public.events set is_hidden=false, is_open=true where slug='...';
update public.events set is_hidden=true, is_open=false
 where slug in ('valorant','minecraft','digital-art-display','tech-crack','chrome-dino-run','quiz-tv-series');
delete from public.schedule_slots
 where event_slug in ('valorant','minecraft','digital-art-display','tech-crack','chrome-dino-run','quiz-tv-series');
