-- Owner only. Sensitive output: save privately, never paste into chat or CI.
BEGIN READ ONLY;
SELECT jsonb_build_object(
  'project', 'ubanpswucfkdvixityoe',
  'generated_at', now(),
  'emails', coalesce(jsonb_agg(DISTINCT p.email_at_consent ORDER BY p.email_at_consent), '[]'::jsonb)
) AS newsletter_consent
FROM public.newsletter_preferences p
JOIN auth.users u ON u.id = p.user_id
WHERE p.subscribed AND p.consent_version = 'lv-newsletter-v1'
  AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
  AND NOT coalesce(u.is_anonymous, false)
  AND (u.banned_until IS NULL OR u.banned_until <= now())
  AND lower(btrim(u.email)) = p.email_at_consent;
COMMIT;
