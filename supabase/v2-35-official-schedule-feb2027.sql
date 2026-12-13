-- v2-35: Replace public.schedule_slots with the official 4-6 Feb 2027 schedule (schedule.pdf).
-- Safe to re-run (idempotent). Clears schedule_slot_id on unscheduled segments (LFR, AI Video,
-- Poster Designing, Gaming Montage, Mobile Photography) and links scheduled segments cleanly.

begin;

update public.events
set schedule_slot_id = null
where schedule_slot_id is not null;

delete from public.schedule_slots;

insert into public.schedule_slots(day, starts_at, ends_at, title, event_slug, sort_order)
select v.day, v.starts_at, v.ends_at, v.title, nullif(v.event_slug, ''), v.sort_order
from (values
  ('Day 1 · Thursday, 4 Feb 2027', '12:00 PM', '1:00 PM', 'Reporting and opening ceremony', '', 1),
  ('Day 1 · Thursday, 4 Feb 2027', '1:00 PM',  '1:20 PM', 'Marvel / DC Quiz', 'quiz-marvel-dc', 2),
  ('Day 1 · Thursday, 4 Feb 2027', '1:25 PM',  '1:45 PM', 'Anime Quiz', 'quiz-anime', 3),
  ('Day 1 · Thursday, 4 Feb 2027', '1:50 PM',  '2:10 PM', 'Gaming Quiz', 'quiz-gaming', 4),
  ('Day 1 · Thursday, 4 Feb 2027', '2:15 PM',  '2:35 PM', 'IT Olympiad', 'it-olympiad', 5),
  ('Day 1 · Thursday, 4 Feb 2027', '2:40 PM',  '3:20 PM', 'Speed Typing', 'speed-typing', 6),
  ('Day 1 · Thursday, 4 Feb 2027', '3:20 PM',  '3:35 PM', 'Prayer and refreshment break', '', 7),
  ('Day 1 · Thursday, 4 Feb 2027', '3:40 PM',  '4:30 PM', 'Rubik’s Cube', 'rubiks-cube', 8),
  ('Day 1 · Thursday, 4 Feb 2027', '3:40 PM',  '4:30 PM', 'Prompt Challenge', 'prompt-challenge', 9),

  ('Day 2 · Friday, 5 Feb 2027',   '8:30 AM',  '11:00 AM', 'MLBB', 'mlbb', 10),
  ('Day 2 · Friday, 5 Feb 2027',   '11:05 AM', '12:20 PM', 'E-Football', 'e-football', 11),
  ('Day 2 · Friday, 5 Feb 2027',   '1:00 PM',  '2:30 PM',  'Namaz and lunch break', '', 12),
  ('Day 2 · Friday, 5 Feb 2027',   '2:30 PM',  '3:50 PM',  'Clash Royale', 'clash-royale', 13),

  ('Day 3 · Saturday, 6 Feb 2027', '8:30 AM',  '10:10 AM', 'Competitive Programming', 'cp', 14),
  ('Day 3 · Saturday, 6 Feb 2027', '10:15 AM', '11:10 AM', 'Code Debugging', 'code-debugging', 15),
  ('Day 3 · Saturday, 6 Feb 2027', '11:15 AM', '11:55 AM', 'Startup Pitch', 'startup-pitch', 16),
  ('Day 3 · Saturday, 6 Feb 2027', '12:00 PM', '12:40 PM', 'Project Display', 'project-display', 17),
  ('Day 3 · Saturday, 6 Feb 2027', '12:45 PM', '1:25 PM',  'Wall Magazine', 'wall-magazine', 18),
  ('Day 3 · Saturday, 6 Feb 2027', '1:30 PM',  '2:00 PM',  'Break', '', 19),
  ('Day 3 · Saturday, 6 Feb 2027', '2:00 PM',  '2:30 PM',  'Result finalization and stage setup', '', 20),
  ('Day 3 · Saturday, 6 Feb 2027', '2:30 PM',  '5:00 PM',  'Prize giving ceremony & Musical Event', '', 21)
) as v(day, starts_at, ends_at, title, event_slug, sort_order);

update public.events e
set schedule_slot_id = s.id
from public.schedule_slots s
where s.event_slug = e.slug;

commit;
