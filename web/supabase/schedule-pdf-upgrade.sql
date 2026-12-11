-- Replace public.schedule_slots with the official 3-day PDF event schedule.
-- Run in Supabase SQL Editor if your database already contains older schedule rows.
begin;
update public.events set schedule_slot_id = null where schedule_slot_id is not null;
delete from public.schedule_slots;
insert into public.schedule_slots(day,starts_at,ends_at,title,event_slug,sort_order)
select v.day, v.starts_at, v.ends_at, v.title, nullif(v.event_slug,''), v.sort_order
from (values
 ('Day 1 · Thursday, 4 Feb 2027','11:00','','Reporting','',1),
 ('Day 1 · Thursday, 4 Feb 2027','11:30','12:00','Opening Ceremony','',2),
 ('Day 1 · Thursday, 4 Feb 2027','12:10','12:30','IT Olympiad','it-olympiad',3),
 ('Day 1 · Thursday, 4 Feb 2027','12:40','1:00','Marvel/DC','quiz-marvel-dc',4),
 ('Day 1 · Thursday, 4 Feb 2027','1:00','2:00','Break','',5),
 ('Day 1 · Thursday, 4 Feb 2027','2:00','4:00','Project Display Setup','project-display',6),
 ('Day 1 · Thursday, 4 Feb 2027','2:00','5:00','Workshop / Stage — Robotics','',7),
 ('Day 1 · Thursday, 4 Feb 2027','2:10','2:30','Gaming Quiz','quiz-gaming',8),
 ('Day 1 · Thursday, 4 Feb 2027','2:30','3:30','Clash Royale','clash-royale',9),
 ('Day 1 · Thursday, 4 Feb 2027','3:40','4:00','Anime Quiz','quiz-anime',10),
 ('Day 2 · Friday, 5 Feb 2027','9:30','','Reporting','',11),
 ('Day 2 · Friday, 5 Feb 2027','10:00','11:00','Wall Magazine Setup','wall-magazine',12),
 ('Day 2 · Friday, 5 Feb 2027','10:00','12:00','Startup Pitch','startup-pitch',13),
 ('Day 2 · Friday, 5 Feb 2027','10:00','12:00','Line Follower Robot (LFR)','lfr',14),
 ('Day 2 · Friday, 5 Feb 2027','10:00','4:00','Project Display (Silent Judging)','project-display',15),
 ('Day 2 · Friday, 5 Feb 2027','11:00','12:00','Wall Magazine Judging','wall-magazine',16),
 ('Day 2 · Friday, 5 Feb 2027','11:00','12:30','MLBB Final','mlbb',17),
 ('Day 2 · Friday, 5 Feb 2027','12:30','2:00','Break','',18),
 ('Day 2 · Friday, 5 Feb 2027','2:00','3:00','E-football Final','e-football',19),
 ('Day 2 · Friday, 5 Feb 2027','3:20','3:50','Speed Typing','speed-typing',20),
 ('Day 2 · Friday, 5 Feb 2027','4:00','5:00','Workshop / Stage — Celebrity','',21),
 ('Day 3 · Saturday, 6 Feb 2027','8:30','','Reporting','',22),
 ('Day 3 · Saturday, 6 Feb 2027','9:00','11:00','Competitive Programming','cp',23),
 ('Day 3 · Saturday, 6 Feb 2027','10:00','11:00','Rubik’s Cube','rubiks-cube',24),
 ('Day 3 · Saturday, 6 Feb 2027','10:00','12:00','Project Display Judging','project-display',25),
 ('Day 3 · Saturday, 6 Feb 2027','11:10','12:00','Prompt Challenge','prompt-challenge',26),
 ('Day 3 · Saturday, 6 Feb 2027','1:00','2:00','Break','',27),
 ('Day 3 · Saturday, 6 Feb 2027','2:05','3:00','Code Debugging','code-debugging',28),
 ('Day 3 · Saturday, 6 Feb 2027','3:00','4:00','Workshop / Stage — Celebrity','',29),
 ('Day 3 · Saturday, 6 Feb 2027','4:00','5:30','Prize Giving','',30),
 ('Day 3 · Saturday, 6 Feb 2027','6:00','8:00','Speech & Performance','',31)
) as v(day,starts_at,ends_at,title,event_slug,sort_order);
commit;
