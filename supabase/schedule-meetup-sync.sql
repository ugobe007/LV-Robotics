-- ACTIVATION ONLY: do not run until owner approves live apply after preview.
-- Existing project ubanpswucfkdvixityoe. No secret literals in cron commands.
-- Requires pg_cron, pg_net, Supabase Vault and both named secrets.
-- See MEETUP-SYNC-SETUP.md. Never print cron.job.command or decrypted secrets.
BEGIN;
DO $$
BEGIN
  IF (SELECT count(*) FROM vault.decrypted_secrets
      WHERE name = 'lv_meetup_sync_token' AND decrypted_secret ~ '^[a-f0-9]{64}$') <> 1
     OR (SELECT count(*) FROM vault.decrypted_secrets
      WHERE name = 'lv_meetup_gateway_jwt' AND length(decrypted_secret) > 50) <> 1 THEN
    RAISE EXCEPTION 'Required Vault credentials missing or ambiguous';
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'meetup-sync') THEN
    PERFORM cron.unschedule('meetup-sync');
  END IF;
END $$;
SELECT cron.schedule('meetup-sync', '0 */6 * * *', $job$
  SELECT net.http_post(
    url := 'https://ubanpswucfkdvixityoe.supabase.co/functions/v1/meetup-sync?mode=apply',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='lv_meetup_gateway_jwt'),
      'x-meetup-sync-token',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='lv_meetup_sync_token')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$job$);
COMMIT;
SELECT jobname, schedule, active FROM cron.job WHERE jobname='meetup-sync';
