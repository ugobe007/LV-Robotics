-- Owner-only activation, project ubanpswucfkdvixityoe. No enrollment or external calls.
BEGIN;
CREATE TABLE lv_newsletter_private.sync_lease (
  singleton boolean PRIMARY KEY CHECK (singleton),
  token uuid NOT NULL,
  expires_at timestamptz NOT NULL
);
ALTER TABLE lv_newsletter_private.sync_lease ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON lv_newsletter_private.sync_lease FROM PUBLIC, anon, authenticated;
CREATE FUNCTION lv_newsletter_private.sync_consent() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT jsonb_build_object('project','ubanpswucfkdvixityoe','emails',
  coalesce(jsonb_agg(DISTINCT p.email_at_consent ORDER BY p.email_at_consent),'[]'::jsonb))
 FROM public.newsletter_preferences p JOIN auth.users u ON u.id=p.user_id
 WHERE p.subscribed AND p.consent_version='lv-newsletter-v1'
 AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
 AND NOT coalesce(u.is_anonymous,false)
 AND (u.banned_until IS NULL OR u.banned_until<=now())
 AND lower(btrim(u.email))=p.email_at_consent;
$$;
CREATE FUNCTION lv_newsletter_private.sync_lock(lease_token uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 INSERT INTO lv_newsletter_private.sync_lease(singleton,token,expires_at)
 VALUES(true,lease_token,clock_timestamp()+interval '5 minutes')
 ON CONFLICT(singleton) DO UPDATE SET token=excluded.token,expires_at=excluded.expires_at
 WHERE lv_newsletter_private.sync_lease.expires_at < clock_timestamp();
 RETURN FOUND;
END $$;
CREATE FUNCTION lv_newsletter_private.sync_unlock(lease_token uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 DELETE FROM lv_newsletter_private.sync_lease WHERE singleton AND token=lease_token;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION lv_newsletter_private.sync_consent(), lv_newsletter_private.sync_lock(uuid), lv_newsletter_private.sync_unlock(uuid) FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA lv_newsletter_private TO service_role;
GRANT EXECUTE ON FUNCTION lv_newsletter_private.sync_consent(), lv_newsletter_private.sync_lock(uuid), lv_newsletter_private.sync_unlock(uuid) TO service_role;
CREATE FUNCTION public.lv_newsletter_sync_consent() RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT lv_newsletter_private.sync_consent(); $$;
CREATE FUNCTION public.lv_newsletter_sync_lock(lease_token uuid) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT lv_newsletter_private.sync_lock(lease_token); $$;
CREATE FUNCTION public.lv_newsletter_sync_unlock(lease_token uuid) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT lv_newsletter_private.sync_unlock(lease_token); $$;
REVOKE ALL ON FUNCTION public.lv_newsletter_sync_consent(), public.lv_newsletter_sync_lock(uuid), public.lv_newsletter_sync_unlock(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lv_newsletter_sync_consent(), public.lv_newsletter_sync_lock(uuid), public.lv_newsletter_sync_unlock(uuid) TO service_role;
COMMIT;
