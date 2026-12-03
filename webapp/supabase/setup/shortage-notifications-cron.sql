-- OPTIONAL MANUAL ACTIVATION. Run only after the migration, Edge Function and
-- secrets are installed and a test has delivered. This file is not a migration.
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF to_regclass('vault.decrypted_secrets') IS NULL THEN
    RAISE EXCEPTION 'Enable Supabase Vault and configure sygkro_project_url and sygkro_shortage_worker_token first';
  END IF;
END;
$$;
CREATE OR REPLACE FUNCTION private.invoke_shortage_worker() RETURNS BIGINT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE project_url TEXT; worker_token TEXT;
BEGIN
  SELECT decrypted_secret INTO project_url FROM vault.decrypted_secrets WHERE name = 'sygkro_project_url';
  SELECT decrypted_secret INTO worker_token FROM vault.decrypted_secrets WHERE name = 'sygkro_shortage_worker_token';
  IF project_url IS NULL OR project_url !~ '^https://[a-z0-9-]+\.supabase\.co$' OR length(coalesce(worker_token, '')) < 32 THEN
    RAISE EXCEPTION 'Configure the standard Supabase project URL and a strong dedicated worker token in Vault';
  END IF;
  RETURN net.http_post(
    url := project_url || '/functions/v1/send-bird-email',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || worker_token),
    body := '{"action":"process"}'::JSONB,
    timeout_milliseconds := 90000
  );
END;
$$;
REVOKE ALL ON FUNCTION private.invoke_shortage_worker() FROM PUBLIC, anon, authenticated, service_role;
-- Fail now, rather than installing a job that can only fail every minute.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'sygkro_project_url'
      AND decrypted_secret ~ '^https://[a-z0-9-]+\.supabase\.co$')
    OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'sygkro_shortage_worker_token' AND length(decrypted_secret) >= 32) THEN
    RAISE EXCEPTION 'Missing or invalid shortage scheduler Vault secrets';
  END IF;
END;
$$;
SELECT cron.schedule('sygkro-shortage-notifications', '* * * * *', 'SELECT private.invoke_shortage_worker();');
