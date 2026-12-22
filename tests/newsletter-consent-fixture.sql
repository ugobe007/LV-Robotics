-- Synthetic CI only. Never run this fixture against a hosted project.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,deleted_at timestamptz,is_anonymous boolean,banned_until timestamptz);
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT (auth.jwt()->>'sub')::uuid $$;
GRANT USAGE ON SCHEMA auth TO authenticated,anon;
INSERT INTO auth.users VALUES
('00000000-0000-0000-0000-000000000001','one@example.invalid',now(),NULL,false,NULL),
('00000000-0000-0000-0000-000000000002','two@example.invalid',now(),NULL,false,NULL),
('00000000-0000-0000-0000-000000000003','unverified@example.invalid',NULL,NULL,false,NULL);
\ir ../supabase/newsletter-consent-activation.sql
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM public.newsletter_preferences)=0;
  ASSERT NOT has_table_privilege('anon','public.newsletter_preferences','SELECT');
  ASSERT NOT has_table_privilege('authenticated','public.newsletter_preferences','DELETE');
  ASSERT NOT has_table_privilege('authenticated','public.newsletter_preferences','TRUNCATE');
  ASSERT NOT has_column_privilege('authenticated','public.newsletter_preferences','email_at_consent','UPDATE');
  ASSERT NOT has_function_privilege('authenticated','lv_newsletter_private.record_preference()','EXECUTE');
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","is_anonymous":false}',false);
INSERT INTO public.newsletter_preferences(subscribed) VALUES(true);
DO $$ BEGIN
  ASSERT (SELECT email_at_consent FROM public.newsletter_preferences)='one@example.invalid';
  BEGIN
    INSERT INTO public.newsletter_preferences(user_id,subscribed) VALUES('00000000-0000-0000-0000-000000000002',true);
    RAISE EXCEPTION 'cross-account insertion succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","is_anonymous":false}',false);
DO $$ BEGIN ASSERT (SELECT count(*) FROM public.newsletter_preferences)=0; END $$;
UPDATE public.newsletter_preferences SET subscribed=false WHERE user_id='00000000-0000-0000-0000-000000000001';
SELECT set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003","is_anonymous":false}',false);
DO $$ BEGIN
  BEGIN INSERT INTO public.newsletter_preferences(subscribed) VALUES(true);
    RAISE EXCEPTION 'unverified insertion succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","is_anonymous":false}',false);
DO $$ BEGIN ASSERT (SELECT subscribed FROM public.newsletter_preferences); END $$;
UPDATE public.newsletter_preferences SET subscribed=false;
DO $$ BEGIN ASSERT NOT (SELECT subscribed FROM public.newsletter_preferences); END $$;
UPDATE public.newsletter_preferences SET subscribed=true;
RESET ROLE;
UPDATE auth.users SET email='changed@example.invalid' WHERE id='00000000-0000-0000-0000-000000000001';
UPDATE auth.users SET email='one@example.invalid' WHERE id='00000000-0000-0000-0000-000000000001';
DO $$ BEGIN ASSERT (SELECT count(*) FROM public.newsletter_preferences)=0; END $$;
\ir ../supabase/newsletter-consented-export.sql
