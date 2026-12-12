-- Copied from scpscitcch/ntc-testing@668ce84 supabase/typing-exam-upgrade.sql for NTC v2 (12 Dec 2026).
-- Fast Typing (Speed Typing) online exam system.
-- Run in Supabase SQL Editor AFTER admin.sql (and gate-pass-upgrade.sql).
-- Idempotent: safe to re-run.
--
-- How it works:
--  * The exam page/preview is public, but participating requires login
--    (active participant profile). A Speed Typing registration, when present,
--    is attached to the attempt. Eligibility is re-checked in every function.
--  * typing_exam_start() creates ONE attempt per participant with a random
--    passage; refreshing the page resumes the same attempt/timer.
--  * typing_exam_submit() re-computes WPM/accuracy on the SERVER from the
--    stored passage vs. the typed text (client numbers are never trusted),
--    locks the result, and notifies the participant.
--  * Reports/rankings are visible only to dedicated admins via
--    admin_typing_rankings() (super_admin + segment_judge panel roles),
--    sorted top-to-bottom by net WPM, then accuracy, then raw WPM.

create table if not exists public.typing_passages(
  id serial primary key,
  title text not null default '',
  body text not null check(length(body) between 200 and 6000),
  active boolean not null default true
);

create table if not exists public.typing_attempts(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  registration_id uuid references public.registrations(id) on delete set null,
  passage_text text not null,
  typed_text text not null default '',
  duration_seconds int not null default 120 check(duration_seconds between 30 and 1800),
  status text not null default 'in_progress' check(status in('in_progress','submitted')),
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  correct_chars int,
  typed_chars int,
  accuracy numeric(5,2),
  net_wpm numeric(8,2),
  raw_wpm numeric(8,2),
  created_at timestamptz not null default now()
);

alter table public.typing_passages enable row level security;
alter table public.typing_attempts enable row level security;
revoke all on public.typing_passages, public.typing_attempts from public, anon, authenticated;

-- Passage pool (seeded once; admins may add/edit rows in SQL Editor later)
insert into public.typing_passages(title, body)
select * from (values
  ('Technology and daily life', $p$Technology has changed the way students learn, communicate and create. A phone in every pocket puts a library, a classroom and a studio within reach at any hour. Yet tools alone do not guarantee progress. The students who benefit most are those who combine curiosity with discipline, who ask better questions each day, and who treat every screen as a chance to practice a useful skill. Whether it is writing code, designing a poster or solving a puzzle, steady practice turns small efforts into lasting ability. In a world that rewards speed and clarity, the simplest advantage is to begin early, stay focused, and never stop improving at the craft in front of you.$p$),
  ('The value of practice', $p$No skill is born complete. A pianist repeats the same difficult passage hundreds of times before it sounds effortless, and an athlete trains in the early morning long before the crowd arrives. Practice works because the brain rewires itself around repetition. Each honest attempt leaves a small trace, and those traces add up faster than people expect. The secret is not talent but attention: notice every mistake, correct it slowly, and then build speed only after accuracy is secure. Students who follow this rhythm in typing, mathematics or music soon discover that what once felt impossible becomes ordinary, and what was ordinary becomes the foundation for the next challenge they choose to chase.$p$),
  ('A visit to the river town', $p$Maya stepped off the bus as the sun was rising over the river town. Palm trees leaned above the narrow market street, and shopkeepers were raising their shutters one by one. She bought a warm pastry from a stall near the bridge and watched fishing boats drift past with nets full of silver fish. By noon the heat had settled over the square, so she sat beneath a banyan tree and opened the notebook she carried everywhere. She wrote about the sounds of the town, the smell of rain on hot dust, and the kindness of a stranger who had shown her the way to the old fort. Travel, she decided, was the best classroom of all.$p$),
  ('Science in everyday life', $p$Science is not confined to laboratories and thick textbooks. It appears every time water boils in a kettle, a bicycle slows to a stop, or a seed pushed into dark soil reaches for the light. Good experiments begin with a clear question and careful observation. We measure, compare and record, because memory alone is an unreliable witness. When results surprise us, we repeat the test instead of inventing excuses. Over centuries this patient habit has given us medicine, bridges, satellites and the motors that carry us across oceans. The lesson for every student is simple: look closely at the ordinary world, ask why things behave as they do, and write down what you discover.$p$),
  ('Teamwork and leadership', $p$Every great team shares two things: a clear goal and trust between its members. A leader does not need to be the loudest voice in the room. Often the best leader is the person who listens first, divides the work fairly and notices when someone is struggling. When a project fails, such a leader protects the team from blame and asks what can be learned instead. In competitions like robotics, programming and debate, victory usually belongs to the group that practises together, shares credit generously and recovers quickly from setbacks. Skills like these matter far beyond the stage, because almost every worthwhile achievement in adult life is a team effort.$p$),
  ('Reading widely, thinking deeply', $p$Books are quiet machines for building minds. A novel lets us live another person's life for a week; an essay can overturn an assumption we held for years. Students who read widely develop a larger vocabulary, sharper arguments and a calmer attention span in a world designed to scatter it. Reading also teaches patience: a difficult chapter rewards those who stay with it. The habit need not be large. Twenty minutes before sleep, a newspaper at breakfast, or a story shared with a younger sibling can transform an ordinary month. In time, the reader discovers that words are not decorations on thought, but the very tools with which thought is built.$p$)
) as seed(title, body)
where not exists (select 1 from public.typing_passages);

-- Anyone can VIEW the exam page/preview, but participating requires login:
-- eligible = logged in with an active profile. If the user also has a
-- non-rejected Speed Typing registration it is attached to the attempt.
-- Returns attempt state too.
create or replace function public.typing_exam_access()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  uid pg_catalog.uuid := auth.uid();
  reg public.registrations;
  att public.typing_attempts;
  prof public.profiles;
begin
  if uid is null then
    return pg_catalog.jsonb_build_object('eligible', false, 'reason', 'Please log in first.');
  end if;

  select * into prof from public.profiles where id = uid;
  if prof.id is null or prof.deleted_at is not null or prof.banned_at is not null then
    return pg_catalog.jsonb_build_object('eligible', false, 'reason', 'Your participant account is not active.');
  end if;

  select r.* into reg
  from public.registrations r
  where r.user_id = uid
    and r.event_slug in ('speed-typing', 'fast-typing')
    and r.status <> 'rejected'
  order by r.created_at asc
  limit 1;

  select * into att from public.typing_attempts where user_id = uid;

  return pg_catalog.jsonb_build_object(
    'eligible', true,
    'registered', reg.id is not null,
    'registration_id', reg.id,
    'registration_status', reg.status,
    'duration_seconds', 120,
    'attempt', case when att.id is null then null else pg_catalog.jsonb_build_object(
      'status', att.status,
      'started_at', att.started_at,
      'submitted_at', att.submitted_at,
      'duration_seconds', att.duration_seconds,
      'net_wpm', att.net_wpm,
      'raw_wpm', att.raw_wpm,
      'accuracy', att.accuracy,
      'correct_chars', att.correct_chars,
      'typed_chars', att.typed_chars
    ) end
  );
end $$;
revoke all on function public.typing_exam_access() from public, anon;
grant execute on function public.typing_exam_access() to authenticated;

-- Starts (or resumes) the single attempt and returns the passage.
create or replace function public.typing_exam_start()
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid pg_catalog.uuid := auth.uid();
  access pg_catalog.jsonb;
  att public.typing_attempts;
  passage pg_catalog.text;
begin
  if uid is null then raise exception 'Sign in first'; end if;

  access := public.typing_exam_access();
  if not coalesce((access->>'eligible')::bool, false) then
    raise exception '%', coalesce(access->>'reason', 'You are not eligible for this exam.');
  end if;

  select * into att from public.typing_attempts where user_id = uid for update;
  if att.id is not null then
    if att.status = 'submitted' then
      return pg_catalog.jsonb_build_object(
        'done', true, 'status', 'submitted',
        'net_wpm', att.net_wpm, 'raw_wpm', att.raw_wpm, 'accuracy', att.accuracy,
        'correct_chars', att.correct_chars, 'typed_chars', att.typed_chars,
        'submitted_at', att.submitted_at
      );
    end if;
    return pg_catalog.jsonb_build_object(
      'done', false, 'status', 'in_progress', 'resumed', true,
      'attempt_id', att.id, 'passage_text', att.passage_text,
      'duration_seconds', att.duration_seconds, 'started_at', att.started_at
    );
  end if;

  select body into passage
  from public.typing_passages
  where active
  order by pg_catalog.random()
  limit 1;
  if passage is null then raise exception 'No exam passage is available yet. Please contact an organizer.'; end if;

  insert into public.typing_attempts(user_id, registration_id, passage_text, duration_seconds)
  values (uid, (access->>'registration_id')::pg_catalog.uuid, passage, 120)
  returning * into att;

  return pg_catalog.jsonb_build_object(
    'done', false, 'status', 'in_progress', 'resumed', false,
    'attempt_id', att.id, 'passage_text', att.passage_text,
    'duration_seconds', att.duration_seconds, 'started_at', att.started_at
  );
end $$;
revoke all on function public.typing_exam_start() from public, anon;
grant execute on function public.typing_exam_start() to authenticated;

-- Submits the attempt. Scores are recomputed HERE from the stored passage;
-- whatever the browser calculated is ignored.
create or replace function public.typing_exam_submit(p_typed text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid pg_catalog.uuid := auth.uid();
  att public.typing_attempts;
  typed pg_catalog.text := pg_catalog.left(coalesce(p_typed, ''), 10000);
  cmp_len pg_catalog.int4;
  correct pg_catalog.int4 := 0;
  i pg_catalog.int4;
  mins pg_catalog.numeric;
  rank_ pg_catalog.int4;
begin
  if uid is null then raise exception 'Sign in first'; end if;

  select * into att from public.typing_attempts where user_id = uid for update;
  if att.id is null then raise exception 'Start the exam first.'; end if;

  if att.status <> 'submitted' then
    -- NB: least()/greatest() are parser expressions, not pg_catalog functions,
    -- so pg_catalog.least(...) fails with "function pg_catalog.least(integer,integer) does not exist".
    cmp_len := case when pg_catalog.length(typed) < pg_catalog.length(att.passage_text)
                    then pg_catalog.length(typed) else pg_catalog.length(att.passage_text) end;
    for i in 1 .. cmp_len loop
      if pg_catalog.substr(typed, i, 1) = pg_catalog.substr(att.passage_text, i, 1) then
        correct := correct + 1;
      end if;
    end loop;

    mins := att.duration_seconds::pg_catalog.numeric / 60.0;

    update public.typing_attempts
    set status = 'submitted',
        typed_text = typed,
        submitted_at = pg_catalog.now(),
        correct_chars = correct,
        typed_chars = pg_catalog.length(typed),
        accuracy = case when pg_catalog.length(typed) > 0
                        then pg_catalog.round(correct * 100.0 / pg_catalog.length(typed), 2)
                        else 0 end,
        net_wpm = pg_catalog.round((correct / 5.0) / mins, 2),
        raw_wpm = pg_catalog.round((pg_catalog.length(typed) / 5.0) / mins, 2)
    where id = att.id
    returning * into att;

    -- Report to the participant (dedicated admins see every report live in
    -- the Typing Rankings tab of the admin panel).
    insert into public.user_notifications(user_id, title, body, link)
    values (
      uid,
      'Fast Typing exam submitted',
      'Your result: ' || att.net_wpm || ' net WPM at ' || att.accuracy || '% accuracy. Your report has been sent to the exam admins.',
      '#typing-exam'
    );
  end if;

  select pg_catalog.count(*) + 1 into rank_
  from public.typing_attempts o
  where o.status = 'submitted' and o.id <> att.id
    and (
      o.net_wpm > att.net_wpm
      or (o.net_wpm = att.net_wpm and o.accuracy > att.accuracy)
      or (o.net_wpm = att.net_wpm and o.accuracy = att.accuracy and o.raw_wpm > att.raw_wpm)
      or (o.net_wpm = att.net_wpm and o.accuracy = att.accuracy and o.raw_wpm = att.raw_wpm
          and o.submitted_at < att.submitted_at)
    );

  return pg_catalog.jsonb_build_object(
    'ok', true, 'status', 'submitted', 'rank', rank_,
    'net_wpm', att.net_wpm, 'raw_wpm', att.raw_wpm, 'accuracy', att.accuracy,
    'correct_chars', att.correct_chars, 'typed_chars', att.typed_chars,
    'duration_seconds', att.duration_seconds, 'submitted_at', att.submitted_at
  );
end $$;
revoke all on function public.typing_exam_submit(text) from public, anon;
grant execute on function public.typing_exam_submit(text) to authenticated;

-- Dedicated-admin report: every attempt ranked top-to-bottom.
create or replace function public.admin_typing_rankings(t uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform public.admin_check(t, array['segment_judge']);
  return pg_catalog.jsonb_build_object(
    'stats', (
      select pg_catalog.jsonb_build_object(
        'total_attempts', pg_catalog.count(*),
        'submitted', pg_catalog.count(*) filter (where status = 'submitted'),
        'in_progress', pg_catalog.count(*) filter (where status = 'in_progress'),
        'top_wpm', pg_catalog.max(net_wpm),
        'avg_wpm', pg_catalog.round(pg_catalog.avg(net_wpm) filter (where status = 'submitted'), 2),
        'avg_accuracy', pg_catalog.round(pg_catalog.avg(accuracy) filter (where status = 'submitted'), 2)
      )
      from public.typing_attempts
    ),
    'rows', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)), '[]'::pg_catalog.jsonb)
      from (
        select
          case when a.status = 'submitted'
               then (select pg_catalog.count(*) + 1
                     from public.typing_attempts o
                     where o.status = 'submitted' and o.id <> a.id
                       and (o.net_wpm > a.net_wpm
                            or (o.net_wpm = a.net_wpm and o.accuracy > a.accuracy)
                            or (o.net_wpm = a.net_wpm and o.accuracy = a.accuracy and o.raw_wpm > a.raw_wpm)
                            or (o.net_wpm = a.net_wpm and o.accuracy = a.accuracy and o.raw_wpm = a.raw_wpm
                                and o.submitted_at < a.submitted_at)))
               end as rank,
          a.user_id,
          a.registration_id,
          r.status as registration_status,
          p.exam_code,
          p.full_name,
          p.school,
          p.class,
          a.status,
          a.net_wpm,
          a.raw_wpm,
          a.accuracy,
          a.correct_chars,
          a.typed_chars,
          a.duration_seconds,
          a.started_at,
          a.submitted_at,
          a.typed_text
        from public.typing_attempts a
        join public.profiles p on p.id = a.user_id
        left join public.registrations r on r.id = a.registration_id
        order by (a.status = 'submitted') desc,
                 a.net_wpm desc nulls last,
                 a.accuracy desc nulls last,
                 a.raw_wpm desc nulls last,
                 a.submitted_at asc nulls last,
                 a.started_at asc
      ) x
    )
  );
end $$;
revoke all on function public.admin_typing_rankings(uuid) from public;
grant execute on function public.admin_typing_rankings(uuid) to anon, authenticated;

-- Super-admin only: clear an attempt so a participant can retake (e.g.
-- after a technical failure). Segment judges cannot reset results.
create or replace function public.admin_typing_reset(t uuid, p_user uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.admin_check(t, array[]::pg_catalog.text[]);
  delete from public.typing_attempts where user_id = p_user;
  if not found then raise exception 'No typing attempt found for this participant'; end if;
end $$;
revoke all on function public.admin_typing_reset(uuid, uuid) from public;
grant execute on function public.admin_typing_reset(uuid, uuid) to anon, authenticated;

notify pgrst, 'reload schema';
