# THE SYNCHRONIZER — controlled activation

**Code review is not deployment.** The authoritative production project is
`ubanpswucfkdvixityoe`. Do not migrate to the other project. The owner verified
18 events, 3 linked Meetup IDs and hardened event-write policies. Those three
were restored manually. Preserve all historical records.

## Behavior
- Official public group iCalendar only; no HTML scraping or arbitrary group.
- POST only; gateway JWT verification remains enabled; a separate random
  256-bit, 64-lowercase-hex server token is mandatory in x-meetup-sync-token.
- Preview (default) reads and plans only. Apply is disabled unless the Edge
  secret MEETUP_SYNC_APPLY is exactly enabled. Both modes require the token.
- New, validated upcoming events are inserted and published, never merged.
  Stable ID and canonical Meetup URL are required. Timezone and calendar
  inconsistencies fail closed. Descriptions are intentionally not imported:
  link to Meetup for full details. Cancelled/tentative events, changed existing
  events, potential manual duplicates and missing upcoming linked events are
  reported for review, not automatically changed or deleted.
- Empty valid calendars are distinct from failure. The last live calendar
  check found zero upcoming events; that does not prove real ingestion.
- Existing partial unique Meetup-ID index suffices for plain INSERT; there is
  no ON CONFLICT inference. Confirm it and the unique slug index before apply.
  A conflict fails the batch. A timed-out write may have committed: preview
  before retry. The inventory limit is deliberate; do not bypass it.
- No browser calls the Edge Function; the admin button opens Meetup instead.

## Approval gates (in order)
1. In project SQL Editor, run read-only:
   ```sql
   SELECT to_regclass('cron.job') AS cron_table;
   SELECT indexname,indexdef FROM pg_indexes
   WHERE schemaname='public' AND tablename='events';
   SELECT count(*) AS total, count(meetup_event_id) AS linked FROM public.events;
   ```
   If cron.job exists, run:
   ```sql
   SELECT jobname,schedule,active FROM cron.job WHERE jobname='meetup-sync';
   ```
   Check Edge Functions in the dashboard for the deployed legacy function.
   Pause any legacy schedule before replacement (separate approval). If legacy
   code is live, it remains an exposure until replaced/disabled; don't invoke it.
2. After explicit deployment approval, configure MEETUP_SYNC_TOKEN with a
   locally generated random 64-character lowercase hex secret (e.g. openssl
   rand -hex 32). Keep it out of chat, logs, Git history, client code and shell
   history. Leave MEETUP_SYNC_APPLY unset. Deploy the reviewed index.ts and
   sync.mjs to the existing function with JWT verification enabled.
   No project creation or schema modification is needed for preview.
3. Using a trusted local client or secured dashboard test, POST to
   /functions/v1/meetup-sync?mode=preview with the existing project's legacy
   anon JWT as bearer (gateway only) and the separate token as the custom
   header. Never send a service role key from a browser. Verify no-token
   request is denied and apply is denied while disabled. Check total=18 and
   linked=3 if no other approved changes occurred. When a real future Meetup
   is published, repeat preview and verify exact date, ID and duplicate plan.
4. Only after explicit apply approval, set MEETUP_SYNC_APPLY=enabled. Execute
   one apply request and repeat preview: new IDs should be present, eligible
   should be zero on the second run, and the archive unchanged. Check actual
   database counts and site. Do not create a fake public event for testing.
5. Keep the legacy Supabase Cron job paused. Supabase documents that
   pg_net queued request headers can be read by database roles, even when
   retrieved from Vault. Do not use pg_net to transmit the sync token.
   https://supabase.com/kb/troubleshooting/database-roles-can-read-request-headers-queued-by-pg_net-ad6357
   If the legacy cron command contained a service-role secret, assess
   exposure and rotate only with owner approval; never print the command.
6. The existing GitHub Actions repository may run preview only. Configure
   repository Actions secrets LV_MEETUP_SYNC_TOKEN (same local token) and
   LV_MEETUP_GATEWAY_ANON_JWT (legacy public anon JWT, correct project).
   Do not use a service-role key. Run Meetup Autopilot (preview only) manually
   on main; inspect the sanitized output, must be mode=preview, inserted=0.
   Set repository Actions variable LV_MEETUP_PREVIEW_ENABLED=true only
   after manual proof; schedule runs every six hours at minute 17 UTC.
   Unset the variable to stop scheduled invocations. Keep Edge apply disabled.
   No automatic apply path exists in this workflow. A genuine future event
   and explicit apply approval remain mandatory before automatic imports.
   GitHub may delay scheduled jobs or disable schedules on inactive public
   repositories; check actual workflow runs, not just cron syntax.
