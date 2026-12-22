# Member Center — existing-account access and next activation gates
Authoritative project: ubanpswucfkdvixityoe. No schema, policy, Auth configuration or
production data changes in this PR. The owner previously verified zero member
profiles, a confirmed administrator account, and no public access to members.

The new page uses server-verified Auth getUser, requires email confirmation and
non-anonymous identity, and queries only its own user_id. A profile being present
is not approval, CES affiliation verification, or administrator authorization.
No new account is created by password sign-in; no profile fields are exposed or
edited. Signup remains off. Join and account recovery are manual email drafts;
the mailbox deliverability has not yet been verified.

## Read-only production check before reopening onboarding
Run in the correct Supabase SQL Editor, not Terminal:
```sql
SELECT jsonb_build_object(
 'columns', (SELECT jsonb_agg(jsonb_build_object(
   'name',column_name,'type',data_type,'nullable',is_nullable,'default',column_default)
   ORDER BY ordinal_position) FROM information_schema.columns
   WHERE table_schema='public' AND table_name='members'),
 'constraints', (SELECT jsonb_agg(pg_get_constraintdef(oid))
   FROM pg_constraint WHERE conrelid='public.members'::regclass),
 'member_count', (SELECT count(*) FROM public.members),
 'auth_count', (SELECT count(*) FROM auth.users),
 'confirmed_auth_count', (SELECT count(*) FROM auth.users WHERE email_confirmed_at IS NOT NULL),
 'policies', (SELECT jsonb_agg(jsonb_build_object('name',policyname,'roles',roles,'cmd',cmd,'using',qual,'check',with_check))
   FROM pg_policies WHERE schemaname='public' AND tablename='members')
) AS member_center_preflight;
```
No emails, profile data, credentials or personal identifying values are returned.

## Before registration or recovery is opened
- Verify actual Auth settings (email provider, public signup, confirmation, SMTP,
  canonical www.lvrobotics.org redirect allowlist, CAPTCHA/rate limits).
- Confirm info@lvrobotics.org receives mail. No automated sends by this PR.
- Agree on a membership approval model separate from Auth account existence and
  user-editable profile fields; approval must be administrator-controlled.
- Review actual schema and grants before proposing minimal onboarding DDL.
  Do not import the 600+ Meetup members as website Auth users or invent profiles.
- Check actual signed-in owner, signed-out visitor and sign-out using the existing
  confirmed account, without sharing passwords. Test reset on an authorized
  account after email and redirect settings are proven. Test non-admin isolation.
- CES letters remain individually reviewed and manually issued; no public signed
  blank letter or automatic qualification claims. 


## Enrollment phase — owner-approved activation only
The owner's December 22 preflight showed eight Auth accounts, six confirmed,
zero members, unique user_id/email, and a mandatory phone column. The proposed
manual SQL member-enrollment-activation.sql keeps the existing members table,
makes phone optional and uses a separate approval ledger. It refuses a changed
zero-member baseline and must never run automatically on merge or deploy.
Existing confirmed accounts can submit minimal name/email/consent requests once
the ledger is available. No public signup, password recovery, newsletter opt-in
or auto-issued CES letter is enabled. A verified login is not membership.
The legacy dashboard's member count includes submitted profiles; approval count
comes from member_approvals. The Member Center review queue lists up to 50 newest
requests and allows explicit approval/decline only after live super-admin lookup.
Profile deletion cascades the decision; a reapplication is pending again.
The current ledger records the latest decision, not an immutable decision history.
Do not run activation SQL until the owner confirms Auth email confirmation,
signup/provider settings, intended privacy disclosure and reviews the PR.
After applying, verify grants and policies in SQL Editor, then use approved
real accounts to verify owner application, cross-account denial, administrator
approval and status after reload. Do not use strangers' credentials or fake
public members. No temporary database or deployment is implied.


## Open enrollment — owner-approved next phase
No invitation or special join code. Email/password signup uses the exact
canonical www.lvrobotics.org/members.html confirmation redirect and PKCE.
A verified account submits its own name and consent. A private trigger verifies
the current Auth identity and records an automatic approval atomically; no
ordinary user can write the decision ledger. Admin overrides have distinct
administrator provenance. No automatic CES letters or email marketing.
Deletion of a profile still removes its decision; deactivation is not a ban.

Rollout (manual only, no changes on merge):
1. Keep public Auth signup disabled. Verify Confirm email ON, anonymous login OFF,
   Email provider ON, password minimum >=12, rate limits, and the intended
   privacy disclosure. Configure and actually test custom SMTP with an
   owner-controlled external address; confirm domain and exact HTTPS redirect.
   Review signup abuse controls and public community posting/storage policies
   before opening. If CAPTCHA is enabled this page needs explicit token
   integration before enabling signup; do not disable protection to bypass it.
2. Run `open-enrollment-activation.sql` only in project ubanpswucfkdvixityoe.
   It refuses any changed zero-member/zero-approval baseline. No account import,
   implicit confirmation, manual reviewer impersonation, or production writes
   are performed by CI. Deploy the reviewed code after SQL verification.
3. Verify actual RLS with distinct owner-controlled accounts; confirm automatic
   decision source/reviewer null, no access to other profiles, no direct ledger
   insert/update, signed-out behavior. Verify the email link's redirect and
   confirmation, existing login, privacy consent and sign-out. No unknown account
   credentials. Check admin override is correctly attributed. Review advisors.
4. Only after these gates, enable documented public Auth signup for the controlled
   smoke test and then public use. Immediately disable signup if delivery,
   confirmation or auth boundaries fail; do not drop member profiles or ledger.
   Supabase signup is a project-wide Auth setting: review other pages and
   existing authenticated privileges first. Public signup does not grant CES
   eligibility. Password recovery is still manual pending email tests.
