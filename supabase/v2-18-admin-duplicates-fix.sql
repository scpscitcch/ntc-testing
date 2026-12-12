-- v2-18: Duplicates page failed with "column reference id is ambiguous"
-- (profiles and auth.users both have id, phone, deleted_at). Same logic, columns qualified.
CREATE OR REPLACE FUNCTION public.admin_duplicates(t uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$ begin
 perform public.admin_check(t,array['super_admin']);
 return (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('field',field,'value',value,'records',records)),'[]') from (
  select 'phone' field,pg_catalog.regexp_replace(phone,'\D','','g') value,pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind',kind,'id',id,'exam_code',exam_code,'name',name,'email',email)) records from (select 'account' kind,p.id,p.exam_code,p.full_name name,p.phone,pg_catalog.lower(u.email) email from public.profiles p join auth.users u on u.id=p.id where p.deleted_at is null union all select 'walkin',w.id,w.exam_code,w.full_name,w.phone,pg_catalog.lower(w.email) from public.walk_in_participants w where w.deleted_at is null) allp where phone<>'' group by pg_catalog.regexp_replace(phone,'\D','','g') having pg_catalog.count(*)>1
  union all select 'email',pg_catalog.lower(email),pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind',kind,'id',id,'exam_code',exam_code,'name',name,'email',email)) from (select 'account' kind,p.id,p.exam_code,p.full_name name,pg_catalog.lower(u.email) email from public.profiles p join auth.users u on u.id=p.id where p.deleted_at is null union all select 'walkin',w.id,w.exam_code,w.full_name,pg_catalog.lower(w.email) from public.walk_in_participants w where w.deleted_at is null and w.email<>'') e group by pg_catalog.lower(email) having pg_catalog.count(*)>1
  union all select 'student_id',pg_catalog.lower(student_id),pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind',kind,'id',id,'exam_code',exam_code,'name',name,'email',email)) from (select 'account' kind,p.id,p.exam_code,p.full_name name,p.student_id,pg_catalog.lower(u.email) email from public.profiles p join auth.users u on u.id=p.id where p.deleted_at is null and p.student_id<>'' union all select 'walkin',w.id,w.exam_code,w.full_name,w.student_id,pg_catalog.lower(w.email) from public.walk_in_participants w where w.deleted_at is null and w.student_id<>'') s group by pg_catalog.lower(student_id) having pg_catalog.count(*)>1
 ) d);
end $function$;
