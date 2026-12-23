# THE COMMUNITY BRIDGE — Phase II: live read-only candidate reconciliation

This review PR performs no enrollment, schema change, contact modification or
mail send. The target remains Supabase project `ubanpswucfkdvixityoe`, not the
other Las Vegas Robotics project, and Resend segment `defb6ebf-adc3-4b02-92f7-342e6ea17ff7`
(LV Robotics Newsletter). The connected assistant account does not currently
have access to the actual target; owner-side read-only preview is required.

## One command after merge

Use the reviewed export in Downloads (adjust the path if moved):
```sh
python3 scripts/community_reconcile.py "$HOME/Downloads/las-vegas-robotics-meetup_552a162c-cdf9-4b59-b43a-5845dce8a214_group_members.csv" --confirm-sha REVIEWED_EXPORT_SHA256
```
The SHA must match Phase I's private preview and the scope of the documented
permission. The tool checks 698 member IDs and 379 distinct addresses. It prompts
for a project-scoped Supabase Management API database-read access token and the
existing Resend CONTACT key (not the sending-only key). Neither is saved or printed.
Do not paste secrets into chat or command history. Resend full-access credentials
are broad authority; this script uses GET only. Supabase uses the fixed Management
API read-only endpoint (POST SELECT only), checks effective read-only role and
transaction flag, and stops if those guarantees cannot be established. No fallback
to a write-capable endpoint. See official docs:
https://supabase.com/docs/reference/api/v1-read-only-query
https://resend.com/docs/api-reference/pagination
https://resend.com/docs/dashboard/api-keys/permissions

The tool reads the current website account and preference state, the exact segment,
every page of global contacts, segment contacts, and suppressions. It verifies the
provider and database snapshots twice and rejects drift, malformed/inconsistent
data and pagination failures. No address or member ID is printed, no roster
information is sent to either API, and no local private output is written.
The output is a count-only candidate plan, not a send authorization. An existing
website account without current verified opt-in is held, even with documented
Meetup permission. Explicit website opt-outs and provider blocks win. The
counts for website and provider holds can overlap. Matching snapshots are not
an atomic guarantee; an external state change can still happen afterward.

## Before any activation

The resulting projected union is not the actual Resend count. A private imported
consent registry, durable revocation history (website transitions and provider
blocks), and a reviewed common eligibility function for scheduled sync and
Publisher export remain necessary. The existing engine's 90-second deadline and
10-operation cap were designed for a small audience and must be rehearsed at
the larger scale. Preserve the currently deployed schedule and segment unchanged
until a separate reviewed activation/cutover, including rollback and bounded
batches. Never import directly into Resend while the current sync owns the segment.
No auth accounts will be created; no suppression will be cleared. No broadcast
until actual reconciled recipient count and new final owner approval.
