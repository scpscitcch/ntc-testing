-- Stage 0 wording cleanup on the current payment function definitions; names and behavior are unchanged.
do $migration$
declare
  v_oid regprocedure;
  v_def text;
begin
  foreach v_oid in array array[
    'public.register(text,text,text[],text,text,text)'::regprocedure,
    'public.register(text,text,text,text,text,text[],text,text,text,text,text)'::regprocedure,
    'public.request_cyber_pass(text,text,text)'::regprocedure,
    'public.admin_booth_register(uuid,jsonb)'::regprocedure
  ] loop
    select pg_catalog.pg_get_functiondef(v_oid::oid) into v_def;
    v_def := pg_catalog.replace(v_def,'CP code (Club Partner code) or CA code','Club Partner code or CA code');
    execute v_def;
  end loop;
end $migration$;
