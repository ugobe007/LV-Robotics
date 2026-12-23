# Subscriber autopilot (review and activation runbook)

No mail send, contact import, deployment or SQL execution happens on merge. A dedicated
Resend full-access key is required for Contacts and Suppressions APIs; this is broad
account authority, not segment-scoped. Do not reuse the Supabase SMTP or newsletter
sending key. Review the team/account scope and approve this credential separately.
Keep it solely in the existing LV Robotics Supabase Edge secrets. GitHub only receives
a random function invocation token and the existing gateway JWT, not subscriber data.

## Initial manual subscriber
Run supabase/newsletter-consented-export.sql in the SQL Editor of project
ubanpswucfkdvixityoe. Inspect privately; never post addresses in chat/GitHub.
Ensure the Resend team has the exact LV Robotics Newsletter segment
defb6ebf-adc3-4b02-92f7-342e6ea17ff7. Check the global contact and suppression lists
(including provider bounces/complaints). Only create a genuinely absent eligible
contact, or add an existing non-unsubscribed contact to that segment. Never change
global unsubscribe flags. Do not create a contact solely because it received a test.

## Activation after review
1. Verify project, existing newsletter_preferences schema and private schema; execute
   supabase/newsletter-sync-activation.sql once as owner. Validate service_role-only
   EXECUTE and no readable private table for anon/authenticated. No existing opt-ins
   are modified. Verify new RPCs via preview.
2. Set NEWSLETTER_SYNC_TOKEN (openssl rand -hex 32), NEWSLETTER_SYNC_APPLY=disabled
   and NEWSLETTER_RESEND_CONTACT_KEY (dedicated full access) as server-side Edge
   secrets in that exact project. Never output them. Deploy newsletter-sync with
   gateway JWT verification enabled. Do not use --no-verify-jwt. Configure
   LV_NEWSLETTER_SYNC_TOKEN as GitHub Actions secret with matching token; reuse
   LV_MEETUP_GATEWAY_ANON_JWT for gateway only.
3. Deploy the reviewed two-file Edge Function update with JWT verification enabled.
   Keep the GitHub schedule disabled and Edge state literally disabled. Dispatch
   newsletter-sync.yml mode preflight: no JWT, missing/wrong token, GET, invalid
   mode and disabled-write state must all reject. Its special preflight mode
   exits before any upstream I/O even if writes are accidentally enabled (fails
   with writes_not_disabled). It tests the shared state guard, not a real apply.
   Dispatch preview and confirm exactly create=1, add=remove=keep=suppressed=0.
4. After explicit owner approval, set Edge NEWSLETTER_SYNC_APPLY=first-only,
   dispatch mode first once. This state forbids normal apply, including scheduled
   apply; the first mode requires exactly one eligible absent contact, no other
   changes, and revalidates the same sole consent before create and segment add.
   A changed plan or partial run stops; no automatic retries. Set Edge state
   back to disabled immediately, dispatch preview, and confirm keep=1 with
   create=add=remove=suppressed=0. Inspect partial writes privately before any retry.
5. After successful rehearsal and separate owner approval, set Edge
   NEWSLETTER_SYNC_APPLY=enabled and enable LV_NEWSLETTER_SYNC_ENABLED=true for a
   30-minute scheduled reconciliation. Disable by setting the variable false AND
   Edge NEWSLETTER_SYNC_APPLY=disabled. Remove the dedicated key if retiring it.
   No automatic sends, no unsubscribe override, no global contact deletion.
   Do not manually edit this segment during runs.

The engine checks the fixed identity/name, complete paginated contact/segment/suppression
lists, and verified account consent. Removals precede additions. Global unsubscribes and
suppression entries remain authoritative and are not written back as consent revocations:
the original website opt-in record is preserved, and such addresses are excluded from
the segment. Provider-side restoration requires a separate design. Each apply is bounded
to 10 operations and 90 seconds, with a five-minute DB lease and GitHub concurrency.
Re-reads precede each change; external changes can still race API calls and eventual
consistency is possible. A partial run stops; the next authorized run reconciles fresh
state. Large audiences may exceed the deadline/cap and need batching redesign.
Do not broadcast while membership changes or reconciliation is incomplete. Immediately
before a manual broadcast, refresh and run the existing Publisher gate, and independently
check provider suppressions and final recipient count. No automation can authorize a send.

