# LV Robotics Meetup recovery — historical audit (2026-12-21)

**Superseded destination decision:** The owner subsequently audited the original project `ubanpswucfkdvixityoe`, retained it as authoritative, secured its event write policies, and manually restored the three missing events. The owner reported 18 total events and 3 linked IDs. No cutover to `tzitghqmrmsxddysxhvc` is planned. Follow `MEETUP-SYNC-SETUP.md` for the current activation gates; the earlier destination plan below is retained as historical evidence.

## Verified public event restoration (website only)

The Meetup organizer supplied IDs 317541729 and 316886110. Their public pages were checked for title, event date, time zone, venue and group. The existing September fallback 316423143 was also verified. The new read-only homepage calendar keeps these three events in the archive, uses canonical original Meetup links and merges database rows by stable Meetup ID (or identical title and start instant). It never keeps a past event in Upcoming. It no longer invokes the privileged Edge Function on every visitor page load. No change to the database URL, credentials, policies or deployed function in this PR. No membership or admin auth changes.

## Destination audit (read-only)

The user selected the connected **Las Vegas Robotics** project `tzitghqmrmsxddysxhvc` as the intended destination, subject to migration audit. Current homepage JS, admin sync, function config and scheduled SQL point to `ubanpswucfkdvixityoe`. The latter is not visible in the connected Primary account or Supabase account project lists. Source access, backup, source inventory and deployed function/cron health are UNVERIFIED.

| Destination evidence | Result |
| --- | --- |
| Public events | 5 published; newest July 23, 2026 at 5:30 PM PDT |
| Requested Meetup links | 0 matching rows |
| Supabase Edge Functions | none |
| pg_cron / pg_net | not installed |
| Meetup sync fields | missing meetup_event_id, source, synced_at |
| Constraints on events | primary id; unique slug |
| Other data | 28 posts, 38 gallery rows, 0 members, 0 attendee rows |
| Auth/storage | 3 auth users; 3 storage buckets |
| public RLS | enabled on all five visible public tables |
| event policy risk | anon has INSERT and an unrestricted true INSERT policy; authenticated has INSERT/UPDATE/DELETE with true predicates |

No source comparison or recovery point yet. Do NOT point the website at the destination by replacing only its URL/key: other pages, auth, gallery, posts, admin and storage depend on project identity. Do not merge duplicate data blindly. Do not expose service role keys. The old setup document suggests writing the service role key into a cron command; do not follow that approach.

## Follow-up gate: reliable automatic sync

1. Confirm access to source project or obtain an authorized source backup/export. Inventory schema, public data, auth providers and redirect settings, storage/bucket objects and access policies; compare counts and IDs against the destination. Do not transfer secrets to chat or commit them. Confirm recoverable backups and cutover/rollback owner.
2. Before exposing destination, review all roles and harden event write access to authorized administrators or narrowly scoped server sync only; remove permissive public writes after checking application workflows. Validate anonymous read-only and authorized admin access in a test environment. No policy DDL applied by this PR.
3. Verify the official public Meetup calendar actually returns valid iCalendar on a server-side probe. A 200 HTML challenge or invalid calendar is a failure, not zero events. Meetup iCalendar covers upcoming events only; verify supported Meetup API/organizer export for historical backfill and cancellation reconciliation if required. The current public web lookup could not retrieve iCal; group page displayed zero upcoming records. That is not proof of a healthy sync.
4. Prepare idempotent migration for sync fields and a full unique nullable meetup_event_id index (partial unique index is not directly inferred by generic PostgREST on_conflict). Reconcile existing manual duplicates deterministically. Preserve manually curated content and past rows. Review and test before executing.
5. Deploy an authenticated server-only sync function to the confirmed destination. Require service authorization for mutations; separate dry-run from write; canonical event identity, timezone-aware parsing and validation, bounded requests; no public visitor-triggered writes. Validate real feed and fixture with no writes first.
6. Set up the existing six-hour schedule using a secure server-side secret (e.g. Vault/cron), not inline privileged credentials. Alert on fetch, parse or upsert failures; monitor last successful run, source health and event counts. Verify scheduled HTTP response and actual stored rows, not merely cron SQL success.
7. With explicit change approval, backfill verified event metadata, test idempotency, test new future event ingestion and past transition, then switch all website project configuration together and deploy. Verify events, direct Meetup details, auth, post/gallery and admin functions; retain tested rollback path.

Source results: user-supplied public Meetup events, existing repo sync function, schema and scheduling documentation; Supabase read-only inventory of the intended destination. No production writes, no secrets read or changed.
