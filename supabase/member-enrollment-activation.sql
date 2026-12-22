-- OWNER REVIEW / MANUAL ACTIVATION ONLY. Target: ubanpswucfkdvixityoe.
-- Do not run as part of a deployment or against another project.
-- Baseline on 2026-12-22: zero members; existing user_id/email uniqueness.
BEGIN;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname='members' AND c.relrowsecurity
  ) OR (SELECT count(*) FROM public.members) <> 0
    OR to_regclass('public.member_approvals') IS NOT NULL THEN
    RAISE EXCEPTION 'Enrollment baseline changed; review before applying';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.members'::regclass AND pg_get_constraintdef(oid)='UNIQUE (user_id)')
    OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.members'::regclass AND pg_get_constraintdef(oid)='UNIQUE (email)')
    OR NOT EXISTS (SELECT 1 FROM public.admin_users WHERE role='super_admin') THEN
    RAISE EXCEPTION 'Expected identity constraints or administrator missing';
  END IF;
END $$;
-- A phone number is not required for membership. Don't collect one by default.
ALTER TABLE public.members ALTER COLUMN phone DROP NOT NULL;
REVOKE ALL ON TABLE public.members FROM PUBLIC, anon;
-- Retain existing owner policies but require a permanent identity, verified
-- JWT email match and consent for any self-created or self-edited profile.
CREATE POLICY "Enrollment identity and consent on insert" ON public.members
AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (
  user_id=(select auth.uid()) AND (select auth.jwt()->>'is_anonymous')='false'
  AND lower(email)=lower((select auth.jwt()->>'email'))
  AND privacy_consent IS TRUE
  AND length(btrim(first_name)) BETWEEN 1 AND 80
  AND length(btrim(last_name)) BETWEEN 1 AND 80
);
CREATE POLICY "Enrollment identity and consent on update" ON public.members
AS RESTRICTIVE FOR UPDATE TO authenticated
USING (user_id=(select auth.uid()) AND (select auth.jwt()->>'is_anonymous')='false')
WITH CHECK (
  user_id=(select auth.uid()) AND (select auth.jwt()->>'is_anonymous')='false'
  AND lower(email)=lower((select auth.jwt()->>'email'))
  AND privacy_consent IS TRUE
  AND length(btrim(first_name)) BETWEEN 1 AND 80
  AND length(btrim(last_name)) BETWEEN 1 AND 80
);
-- No approval field in a self-editable profile. An absent decision = pending.
CREATE TABLE public.member_approvals (
  user_id uuid PRIMARY KEY REFERENCES public.members(user_id) ON DELETE CASCADE,
  decision text NOT NULL CHECK (decision IN ('approved','declined')),
  reviewer_id uuid NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.member_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.member_approvals FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.member_approvals TO authenticated;
CREATE POLICY "Members read own approval" ON public.member_approvals
FOR SELECT TO authenticated
USING (user_id=(select auth.uid()) AND (select auth.jwt()->>'is_anonymous')='false');
CREATE POLICY "Super administrators read approvals" ON public.member_approvals
FOR SELECT TO authenticated USING (
  (select auth.jwt()->>'is_anonymous')='false' AND EXISTS (
    SELECT 1 FROM public.admin_users a WHERE a.user_id=(select auth.uid()) AND a.role='super_admin'
  )
);
CREATE POLICY "Super administrators create approvals" ON public.member_approvals
FOR INSERT TO authenticated WITH CHECK (
  reviewer_id=(select auth.uid()) AND (select auth.jwt()->>'is_anonymous')='false'
  AND EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id=(select auth.uid()) AND a.role='super_admin')
);
CREATE POLICY "Super administrators update approvals" ON public.member_approvals
FOR UPDATE TO authenticated USING (
  (select auth.jwt()->>'is_anonymous')='false'
  AND EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id=(select auth.uid()) AND a.role='super_admin')
) WITH CHECK (
  reviewer_id=(select auth.uid()) AND (select auth.jwt()->>'is_anonymous')='false'
  AND EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id=(select auth.uid()) AND a.role='super_admin')
);
-- Server timestamp; prevent reassignment of an existing decision.
CREATE FUNCTION public.member_approval_stamp() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
  IF TG_OP='UPDATE' AND NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Approval identity cannot be changed';
  END IF;
  NEW.reviewed_at := now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.member_approval_stamp() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER member_approval_stamp BEFORE INSERT OR UPDATE ON public.member_approvals
FOR EACH ROW EXECUTE FUNCTION public.member_approval_stamp();
DO $$
BEGIN
  IF has_table_privilege('anon','public.member_approvals','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    OR has_table_privilege('authenticated','public.member_approvals','DELETE,TRUNCATE')
    OR has_table_privilege('anon','public.members','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') THEN
    RAISE EXCEPTION 'Unexpected privileges, enrollment activation rolled back';
  END IF;
END $$;
COMMIT;
-- No live verification has been performed by this source file.
