-- MANUAL OWNER ACTIVATION ONLY. Project ubanpswucfkdvixityoe.
-- Do NOT enable public Auth signups until all rollout checklist items are satisfied.
BEGIN;
LOCK TABLE public.members, public.member_approvals IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
  IF (SELECT count(*) FROM public.members) <> 0
    OR (SELECT count(*) FROM public.member_approvals) <> 0
    OR NOT EXISTS (SELECT 1 FROM pg_class WHERE oid='public.members'::regclass AND relrowsecurity)
    OR NOT EXISTS (SELECT 1 FROM pg_class WHERE oid='public.member_approvals'::regclass AND relrowsecurity)
    OR NOT EXISTS (SELECT 1 FROM public.admin_users WHERE role='super_admin')
    OR has_table_privilege('anon','public.members','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    OR has_table_privilege('anon','public.member_approvals','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    OR has_table_privilege('authenticated','public.member_approvals','DELETE,TRUNCATE')
  THEN RAISE EXCEPTION 'Enrollment baseline changed: stop and review'; END IF;
END $$;

ALTER TABLE public.member_approvals
  ALTER COLUMN reviewer_id DROP NOT NULL,
  ADD COLUMN decision_source text NOT NULL DEFAULT 'administrator',
  ADD CONSTRAINT member_approval_provenance CHECK (
    (decision_source='administrator' AND reviewer_id IS NOT NULL)
    OR (decision_source='automatic' AND reviewer_id IS NULL AND decision='approved')
  );
ALTER POLICY "Super administrators create approvals" ON public.member_approvals
WITH CHECK (decision_source='administrator' AND reviewer_id=(select auth.uid())
  AND (select auth.jwt()->>'is_anonymous')='false'
  AND EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id=(select auth.uid()) AND a.role='super_admin'));
ALTER POLICY "Super administrators update approvals" ON public.member_approvals
WITH CHECK (decision_source='administrator' AND reviewer_id=(select auth.uid())
  AND (select auth.jwt()->>'is_anonymous')='false'
  AND EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id=(select auth.uid()) AND a.role='super_admin'));

-- Trigger is private, non-exposed, and not callable by API roles. It validates
-- the actual current Auth user, not just client fields or a stale JWT.
CREATE SCHEMA lv_membership_private;
REVOKE ALL ON SCHEMA lv_membership_private FROM PUBLIC, anon, authenticated;
CREATE FUNCTION lv_membership_private.auto_enroll() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF auth.uid() IS DISTINCT FROM NEW.user_id
    OR (auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'false'
    OR NEW.privacy_consent IS DISTINCT FROM TRUE
    OR NEW.email IS NULL
    OR length(btrim(NEW.first_name)) NOT BETWEEN 1 AND 80
    OR length(btrim(NEW.last_name)) NOT BETWEEN 1 AND 80
    OR NOT EXISTS (
      SELECT 1 FROM auth.users u WHERE u.id=NEW.user_id
      AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
      AND u.is_anonymous IS FALSE AND lower(u.email)=lower(NEW.email)
    )
  THEN RAISE EXCEPTION 'Verified own identity and consent required'; END IF;
  INSERT INTO public.member_approvals(user_id,decision,decision_source,reviewer_id)
    VALUES(NEW.user_id,'approved','automatic',NULL);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lv_membership_private.auto_enroll() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER member_auto_enroll AFTER INSERT ON public.members
FOR EACH ROW EXECUTE FUNCTION lv_membership_private.auto_enroll();

-- Explicit public capability marker, no personal data. Frontend fails closed
-- for signup and enrollment unless the owner has installed this contract.
CREATE FUNCTION public.lv_open_enrollment_ready() RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT true $$;
REVOKE ALL ON FUNCTION public.lv_open_enrollment_ready() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lv_open_enrollment_ready() TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
