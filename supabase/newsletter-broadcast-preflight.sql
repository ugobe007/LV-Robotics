-- Run ONLY in the existing LV Robotics production project: ubanpswucfkdvixityoe.
-- Aggregate-only read-only preflight; no emails, identity rows or writes.
BEGIN READ ONLY;
SELECT to_regclass('public.newsletter_preferences') IS NOT NULL AS preferences_table_exists;
-- If preferences_table_exists is false, stop; use the separately reviewed Subscriber Bridge activation.
SELECT count(*) AS preferences,
       count(*) FILTER (WHERE p.subscribed) AS opted_in_preferences,
       count(*) FILTER (WHERE p.subscribed AND p.consent_version='lv-newsletter-v1'
          AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
          AND NOT coalesce(u.is_anonymous,false)
          AND (u.banned_until IS NULL OR u.banned_until<=now())
          AND lower(btrim(u.email))=p.email_at_consent) AS verified_consented_accounts
FROM public.newsletter_preferences p
JOIN auth.users u ON u.id=p.user_id;
SELECT relrowsecurity AS consent_rls_enabled FROM pg_class WHERE oid='public.newsletter_preferences'::regclass;
COMMIT;
