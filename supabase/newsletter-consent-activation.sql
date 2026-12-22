-- Run once, as the owner, in project ubanpswucfkdvixityoe, after review.
-- No existing member or authentication account is enrolled.
BEGIN;
CREATE SCHEMA lv_newsletter_private;
REVOKE ALL ON SCHEMA lv_newsletter_private FROM PUBLIC, anon, authenticated;
CREATE TABLE public.newsletter_preferences (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  subscribed boolean NOT NULL,
  email_at_consent text NOT NULL,
  consent_changed_at timestamptz NOT NULL,
  consent_version text NOT NULL CHECK (consent_version = 'lv-newsletter-v1')
);
ALTER TABLE public.newsletter_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.newsletter_preferences FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.newsletter_preferences TO authenticated;
GRANT INSERT (user_id, subscribed), UPDATE (subscribed) ON public.newsletter_preferences TO authenticated;
CREATE POLICY newsletter_own_read ON public.newsletter_preferences FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) AND ((SELECT auth.jwt())->>'is_anonymous') IS DISTINCT FROM 'true');
CREATE POLICY newsletter_own_insert ON public.newsletter_preferences FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND ((SELECT auth.jwt())->>'is_anonymous') IS DISTINCT FROM 'true');
CREATE POLICY newsletter_own_update ON public.newsletter_preferences FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()) AND ((SELECT auth.jwt())->>'is_anonymous') IS DISTINCT FROM 'true')
  WITH CHECK (user_id = (SELECT auth.uid()) AND ((SELECT auth.jwt())->>'is_anonymous') IS DISTINCT FROM 'true');

CREATE FUNCTION lv_newsletter_private.record_preference() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE verified_email text;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() <> NEW.user_id
    OR (auth.jwt()->>'is_anonymous') = 'true' THEN
    RAISE EXCEPTION 'verified account required' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(u.email)) INTO verified_email
  FROM auth.users u WHERE u.id = NEW.user_id AND u.email_confirmed_at IS NOT NULL
    AND u.deleted_at IS NULL AND NOT coalesce(u.is_anonymous, false)
    AND (u.banned_until IS NULL OR u.banned_until <= now()) AND btrim(u.email) <> '';
  IF verified_email IS NULL THEN
    RAISE EXCEPTION 'verified account required' USING ERRCODE = '42501';
  END IF;
  NEW.email_at_consent := verified_email;
  NEW.consent_version := 'lv-newsletter-v1';
  IF TG_OP = 'UPDATE' THEN
    IF OLD.subscribed = NEW.subscribed AND OLD.email_at_consent = verified_email THEN
      NEW.consent_changed_at := OLD.consent_changed_at;
      RETURN NEW;
    END IF;
  END IF;
  NEW.consent_changed_at := clock_timestamp();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lv_newsletter_private.record_preference() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER newsletter_record_preference BEFORE INSERT OR UPDATE ON public.newsletter_preferences
FOR EACH ROW EXECUTE FUNCTION lv_newsletter_private.record_preference();

-- Invalidate consent on account email change (even if later changed back).
CREATE FUNCTION lv_newsletter_private.invalidate_email_consent() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF lower(btrim(OLD.email)) IS DISTINCT FROM lower(btrim(NEW.email)) THEN
    DELETE FROM public.newsletter_preferences WHERE user_id = NEW.id;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lv_newsletter_private.invalidate_email_consent() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER lv_newsletter_invalidate_email AFTER UPDATE OF email ON auth.users
FOR EACH ROW EXECUTE FUNCTION lv_newsletter_private.invalidate_email_consent();
COMMIT;
