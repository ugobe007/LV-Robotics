-- RETIRED: do not schedule credential-bearing requests via pg_net.
-- Supabase documents that database roles can read queued HTTP request headers.
-- GitHub Actions is the preview scheduler; the existing cron stays inactive.
-- This script is read-only. Never select cron.job.command or request headers.
SELECT jobname, schedule, active
FROM cron.job
WHERE jobname = 'meetup-sync';
