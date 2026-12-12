-- NTC v2.14 (12 Dec 2026): Fast Typing Exam open switch + extra judging (Talha's request).
--  * site_config.typing_exam_open (default OFF): while off, only admins (public.admins) can take the
--    exam as an admin test; when an organiser switches it on (competition day), participants who
--    registered for Speed Typing can take it.
--  * Judging: mistakes are counted; score = (typed chars / 5 - penalty x mistakes) / minutes
--    (standard net WPM when penalty = 1). Results below the minimum accuracy are not ranked.
--    Penalty and minimum accuracy are set by admins.
--  * Cheating signals for judges: tab switches, paste attempts, backspaces (reported by the browser)
--    and page reloads/resumes (counted by the server).
-- Nothing is removed: every existing column and function keeps working; typing_exam_submit gains an
-- optional second argument.

alter table public.site_config
  add column if not exists typing_exam_open boolean not null default false,
  add column if not exists typing_min_accuracy numeric(5,2) not null default 85 check (typing_min_accuracy between 0 and 100),
  add column if not exists typing_error_penalty numeric(4,2) not null default 1 check (typing_error_penalty between 0 and 10);

alter table public.typing_attempts
  add column if not exists errors int,
  add column if not exists backspaces int not null default 0,
  add column if not exists tab_switches int not null default 0,
  add column if not exists paste_attempts int not null default 0,
  add column if not exists resumes int not null default 0;

-- Access ---------------------------------------------------------------------------------------
create or replace function public.typing_exam_access()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  uid pg_catalog.uuid := auth.uid();
  reg public.registrations;
  att public.typing_attempts;
  prof public.profiles;
  cfg public.site_config;
  adm pg_catalog.bool;
  base pg_catalog.jsonb;
begin
  if uid is null then
    return pg_catalog.jsonb_build_object('eligible', false, 'reason', 'Please log in first.');
  end if;

  select * into prof from public.profiles where id = uid;
  if prof.id is null or prof.deleted_at is not null or prof.banned_at is not null then
    return pg_catalog.jsonb_build_object('eligible', false, 'reason', 'Your participant account is not active.');
  end if;

  select * into cfg from public.site_config where id;
  adm := exists(select 1 from public.admins where user_id = uid);

  select r.* into reg
  from public.registrations r
  where r.user_id = uid
    and r.event_slug in ('speed-typing', 'fast-typing')
    and r.status <> 'rejected'
  order by r.created_at asc
  limit 1;

  select * into att from public.typing_attempts where user_id = uid;

  base := pg_catalog.jsonb_build_object(
    'open', coalesce(cfg.typing_exam_open, false),
    'is_admin', adm,
    'admin_test', adm and not coalesce(cfg.typing_exam_open, false),
    'registered', reg.id is not null,
    'registration_id', reg.id,
    'registration_status', reg.status,
    'duration_seconds', 120,
    'min_accuracy', coalesce(cfg.typing_min_accuracy, 85),
    'error_penalty', coalesce(cfg.typing_error_penalty, 1)
  );

  -- An existing attempt can always be resumed / viewed, even if the exam was switched off meanwhile.
  if att.id is null then
    if not coalesce(cfg.typing_exam_open, false) and not adm then
      return base || pg_catalog.jsonb_build_object('eligible', false, 'closed', true,
        'reason', 'The Fast Typing Exam opens on competition day. Organisers will switch it on when it starts.');
    end if;
    if reg.id is null and not adm then
      return base || pg_catalog.jsonb_build_object('eligible', false, 'need_registration', true,
        'reason', 'Register for Speed Typing first, then come back to this page to take the exam.');
    end if;
  end if;

  return base || pg_catalog.jsonb_build_object(
    'eligible', true,
    'attempt', case when att.id is null then null else pg_catalog.jsonb_build_object(
      'status', att.status,
      'started_at', att.started_at,
      'submitted_at', att.submitted_at,
      'duration_seconds', att.duration_seconds,
      'net_wpm', att.net_wpm,
      'raw_wpm', att.raw_wpm,
      'accuracy', att.accuracy,
      'correct_chars', att.correct_chars,
      'typed_chars', att.typed_chars,
      'errors', att.errors
    ) end
  );
end $$;
revoke all on function public.typing_exam_access() from public, anon;
grant execute on function public.typing_exam_access() to authenticated;

-- Start (unchanged, plus a server-side count of resumes/reloads) ---------------------------------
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
        'errors', att.errors, 'submitted_at', att.submitted_at
      );
    end if;
    update public.typing_attempts set resumes = resumes + 1 where id = att.id returning * into att;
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

-- Ranked view used by both the participant result and the admin report ---------------------------
create or replace function public.typing_ranked()
returns table(id uuid, errors int, score numeric, qualified boolean, rank int)
language sql stable security definer set search_path='' as $$
  with cfg as (
    select coalesce(typing_min_accuracy, 85) ma, coalesce(typing_error_penalty, 1) pen
    from public.site_config where id
  ), b as (
    select a.id, a.status, a.accuracy, a.raw_wpm, a.submitted_at,
      coalesce(a.errors, a.typed_chars - a.correct_chars, 0) errs,
      case when a.status = 'submitted' then
        greatest(0, pg_catalog.round(((coalesce(a.typed_chars,0) / 5.0)
          - (select pen from cfg) * coalesce(a.errors, a.typed_chars - a.correct_chars, 0))
          / (a.duration_seconds / 60.0), 2))
      end sc,
      (a.status = 'submitted' and coalesce(a.accuracy, 0) >= (select ma from cfg)) q
    from public.typing_attempts a
  )
  select b.id, b.errs, b.sc, b.q,
    case when b.q then (pg_catalog.row_number() over (
      order by b.q desc, b.sc desc nulls last, b.accuracy desc nulls last, b.raw_wpm desc nulls last, b.submitted_at asc))::int end
  from b;
$$;
revoke all on function public.typing_ranked() from public, anon, authenticated;

-- Submit: same server-side scoring as before + mistakes and cheating signals ----------------------
drop function if exists public.typing_exam_submit(text);
create or replace function public.typing_exam_submit(p_typed text, p_signals jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid pg_catalog.uuid := auth.uid();
  att public.typing_attempts;
  typed pg_catalog.text := pg_catalog.left(coalesce(p_typed, ''), 10000);
  cmp_len pg_catalog.int4;
  correct pg_catalog.int4 := 0;
  i pg_catalog.int4;
  mins pg_catalog.numeric;
  rk record;
  cfg public.site_config;
  sig pg_catalog.jsonb := coalesce(p_signals, '{}'::pg_catalog.jsonb);
begin
  if uid is null then raise exception 'Sign in first'; end if;

  select * into att from public.typing_attempts where user_id = uid for update;
  if att.id is null then raise exception 'Start the exam first.'; end if;

  if att.status <> 'submitted' then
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
        errors = pg_catalog.length(typed) - correct,
        accuracy = case when pg_catalog.length(typed) > 0
                        then pg_catalog.round(correct * 100.0 / pg_catalog.length(typed), 2)
                        else 0 end,
        net_wpm = pg_catalog.round((correct / 5.0) / mins, 2),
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

-- Admin report: same rows as before + mistakes, score, qualified, signals, settings ----------------
create or replace function public.admin_typing_rankings(t uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg public.site_config;
begin
  perform public.admin_check(t, array['segment_judge']);
  select * into cfg from public.site_config where id;
  return pg_catalog.jsonb_build_object(
    'settings', pg_catalog.jsonb_build_object(
      'open', coalesce(cfg.typing_exam_open, false),
      'min_accuracy', coalesce(cfg.typing_min_accuracy, 85),
      'error_penalty', coalesce(cfg.typing_error_penalty, 1)),
    'stats', (
      select pg_catalog.jsonb_build_object(
        'total_attempts', pg_catalog.count(*),
        'submitted', pg_catalog.count(*) filter (where status = 'submitted'),
        'in_progress', pg_catalog.count(*) filter (where status = 'in_progress'),
        'top_wpm', pg_catalog.max(net_wpm),
        'avg_wpm', pg_catalog.round(pg_catalog.avg(net_wpm) filter (where status = 'submitted'), 2),
        'avg_accuracy', pg_catalog.round(pg_catalog.avg(accuracy) filter (where status = 'submitted'), 2),
        'flagged', pg_catalog.count(*) filter (where tab_switches > 0 or paste_attempts > 0 or resumes > 0)
      )
      from public.typing_attempts
    ),
    'rows', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)), '[]'::pg_catalog.jsonb)
      from (
        select
          rk.rank,
          rk.score,
          rk.errors,
          rk.qualified,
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
          a.typed_text,
          a.backspaces,
          a.tab_switches,
          a.paste_attempts,
          a.resumes,
          exists(select 1 from public.admins ad where ad.user_id = a.user_id) as is_admin_test
        from public.typing_attempts a
        join public.typing_ranked() rk on rk.id = a.id
        join public.profiles p on p.id = a.user_id
        left join public.registrations r on r.id = a.registration_id
        order by (a.status = 'submitted') desc,
                 rk.qualified desc,
                 rk.score desc nulls last,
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

-- Admin settings: open switch, minimum accuracy, mistake penalty ---------------------------------
create or replace function public.admin_typing_settings(t uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg public.site_config;
begin
  perform public.admin_check(t, array['segment_judge']);
  update public.site_config set
    typing_exam_open = case when p ? 'open' then coalesce((p->>'open')::bool, false) else typing_exam_open end,
    typing_min_accuracy = case when p ? 'min_accuracy' then greatest(0, least(100, (p->>'min_accuracy')::numeric)) else typing_min_accuracy end,
    typing_error_penalty = case when p ? 'error_penalty' then greatest(0, least(10, (p->>'error_penalty')::numeric)) else typing_error_penalty end,
    updated_at = pg_catalog.now()
  where id
  returning * into cfg;
  return pg_catalog.jsonb_build_object('open', cfg.typing_exam_open,
    'min_accuracy', cfg.typing_min_accuracy, 'error_penalty', cfg.typing_error_penalty);
end $$;
revoke all on function public.admin_typing_settings(uuid, jsonb) from public;
grant execute on function public.admin_typing_settings(uuid, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
