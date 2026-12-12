-- NTC v2.15 (12 Dec 2026): standard word-by-word typing scoring (Talha: "do what is actually done everywhere").
--  * Each typed word is compared with the same word of the passage (Monkeytype / 10FastFingers style).
--    A wrong or skipped letter now costs only that word; before, one slip shifted every later letter
--    and counted them all as mistakes.
--      - letters in a word: compared one by one; extra letters are mistakes
--      - a finished word that is too short: the missing letters are mistakes
--      - the space after each finished word counts as a correct character
--  * Accuracy = correct / (correct + mistakes).
--  * Finishing the whole passage early ends the exam and uses the real time taken, so fast typists
--    are not capped at passage length / 2 minutes (about 62-70 WPM for the current passages).
-- Only typing_exam_submit changes (same arguments). Stored columns are unchanged.

create or replace function public.typing_score_text(p_passage text, p_typed text)
returns table(correct int, errors int, finished boolean)
language plpgsql immutable set search_path='' as $$
declare
  pw pg_catalog.text[] := pg_catalog.regexp_split_to_array(pg_catalog.btrim(coalesce(p_passage, '')), '\s+');
  tw pg_catalog.text[] := pg_catalog.regexp_split_to_array(pg_catalog.ltrim(coalesce(p_typed, '')), '\s+');
  np pg_catalog.int4 := coalesce(pg_catalog.array_length(pw, 1), 0);
  nt pg_catalog.int4 := coalesce(pg_catalog.array_length(tw, 1), 0);
  w pg_catalog.text; p pg_catalog.text;
  i pg_catalog.int4; j pg_catalog.int4;
begin
  correct := 0; errors := 0; finished := false;
  for i in 1 .. nt loop
    w := tw[i];
    if i > np then errors := errors + pg_catalog.length(w); continue; end if;
    p := pw[i];
    for j in 1 .. pg_catalog.length(w) loop
      if j <= pg_catalog.length(p) and pg_catalog.substr(w, j, 1) = pg_catalog.substr(p, j, 1)
      then correct := correct + 1; else errors := errors + 1; end if;
    end loop;
    if i < nt then
      -- a finished word (a space was typed after it)
      if pg_catalog.length(w) < pg_catalog.length(p) then errors := errors + pg_catalog.length(p) - pg_catalog.length(w); end if;
      if i < np then correct := correct + 1; end if; -- the space between words
    end if;
  end loop;
  -- Finished = every word reached and the last word typed to full length.
  finished := np > 0 and (nt > np or (nt = np and pg_catalog.length(tw[nt]) >= pg_catalog.length(pw[np])));
  return next;
end $$;
revoke all on function public.typing_score_text(text, text) from public, anon, authenticated;

create or replace function public.typing_exam_submit(p_typed text, p_signals jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid pg_catalog.uuid := auth.uid();
  att public.typing_attempts;
  typed pg_catalog.text := pg_catalog.left(coalesce(p_typed, ''), 10000);
  sc record;
  secs pg_catalog.numeric;
  mins pg_catalog.numeric;
  rk record;
  cfg public.site_config;
  sig pg_catalog.jsonb := coalesce(p_signals, '{}'::pg_catalog.jsonb);
begin
  if uid is null then raise exception 'Sign in first'; end if;

  select * into att from public.typing_attempts where user_id = uid for update;
  if att.id is null then raise exception 'Start the exam first.'; end if;

  if att.status <> 'submitted' then
    select * into sc from public.typing_score_text(att.passage_text, typed);

    secs := att.duration_seconds;
    if sc.finished then
      -- finished early: use the real time taken, never more than the limit
      -- (whole seconds, at least 30 as the table requires, so the stored time and the score always agree)
      secs := greatest(30, least(att.duration_seconds::pg_catalog.numeric,
        pg_catalog.ceil(extract(epoch from (pg_catalog.now() - att.started_at))::pg_catalog.numeric)));
    end if;
    mins := secs / 60.0;

    update public.typing_attempts
    set status = 'submitted',
        typed_text = typed,
        submitted_at = pg_catalog.now(),
        correct_chars = sc.correct,
        typed_chars = pg_catalog.length(typed),
        errors = sc.errors,
        duration_seconds = secs::int,
        accuracy = case when sc.correct + sc.errors > 0
                        then pg_catalog.round(sc.correct * 100.0 / (sc.correct + sc.errors), 2)
                        else 0 end,
        net_wpm = pg_catalog.round((sc.correct / 5.0) / mins, 2),
        raw_wpm = pg_catalog.round((pg_catalog.length(typed) / 5.0) / mins, 2),
        backspaces = greatest(0, least(100000, coalesce((sig->>'backspaces')::int, 0))),
        tab_switches = greatest(0, least(10000, coalesce((sig->>'tab_switches')::int, 0))),
        paste_attempts = greatest(0, least(10000, coalesce((sig->>'paste_attempts')::int, 0)))
    where id = att.id
    returning * into att;

    insert into public.user_notifications(user_id, title, body, link)
    values (
      uid,
      'Fast Typing exam submitted',
      'Your result: ' || att.net_wpm || ' net WPM at ' || att.accuracy || '% accuracy. Your report has been sent to the exam admins.',
      '#typing-exam'
    );
  end if;

  select * into cfg from public.site_config where id;
  select * into rk from public.typing_ranked() r where r.id = att.id;

  return pg_catalog.jsonb_build_object(
    'ok', true, 'status', 'submitted', 'rank', rk.rank,
    'net_wpm', att.net_wpm, 'raw_wpm', att.raw_wpm, 'accuracy', att.accuracy,
    'correct_chars', att.correct_chars, 'typed_chars', att.typed_chars,
    'errors', rk.errors, 'score', rk.score, 'qualified', rk.qualified,
    'min_accuracy', coalesce(cfg.typing_min_accuracy, 85),
    'duration_seconds', att.duration_seconds, 'submitted_at', att.submitted_at
  );
end $$;
revoke all on function public.typing_exam_submit(text, jsonb) from public, anon;
grant execute on function public.typing_exam_submit(text, jsonb) to authenticated;

notify pgrst, 'reload schema';
