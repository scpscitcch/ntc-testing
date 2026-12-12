-- v2-17: Email-only login (Talha, 12 Dec 2026). The phone -> email lookup is no longer used by the site,
-- so public access to it is removed. The function itself is kept and can be re-enabled with a GRANT.
revoke all on function public.resolve_login_email(text) from public, anon, authenticated;
