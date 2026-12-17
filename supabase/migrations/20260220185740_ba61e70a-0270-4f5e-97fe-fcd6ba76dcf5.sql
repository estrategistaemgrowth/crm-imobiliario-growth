
-- Enable pg_net extension for HTTP calls from triggers
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- Function to sync task creation to Imoview
CREATE OR REPLACE FUNCTION public.sync_task_to_imoview()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _action text;
  _supabase_url text;
  _service_key text;
BEGIN
  -- Only sync relevant task types
  IF NEW.task_type NOT IN ('FIRST_MESSAGE_SENT', 'FOLLOWUP_SCHEDULED', 'VISIT_SCHEDULED', 'OBJECTION_LOGGED', 'FOLLOWUP_DONE') THEN
    RETURN NEW;
  END IF;

  -- Determine action
  IF TG_OP = 'INSERT' THEN
    _action := 'create';
  ELSIF TG_OP = 'UPDATE' AND NEW.status = 'done' AND (OLD.status IS DISTINCT FROM 'done') THEN
    _action := 'complete';
  ELSE
    RETURN NEW;
  END IF;

  -- Get config from vault/env
  SELECT decrypted_secret INTO _supabase_url FROM vault.decrypted_secrets WHERE name = 'SUPABASE_URL' LIMIT 1;
  SELECT decrypted_secret INTO _service_key FROM vault.decrypted_secrets WHERE name = 'SUPABASE_SERVICE_ROLE_KEY' LIMIT 1;

  -- Skip if missing config
  IF _supabase_url IS NULL OR _service_key IS NULL THEN
    RAISE WARNING '[sync_task_to_imoview] Missing SUPABASE_URL or SERVICE_ROLE_KEY';
    RETURN NEW;
  END IF;

  -- Call edge function via pg_net
  PERFORM extensions.http_post(
    url := _supabase_url || '/functions/v1/imoview-sync-activities',
    body := jsonb_build_object('action', _action, 'task_id', NEW.id)::text,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || _service_key
    )::jsonb
  );

  RETURN NEW;
END;
$$;

-- Trigger on INSERT (new task -> create activity in Imoview)
CREATE TRIGGER trg_sync_task_create_to_imoview
AFTER INSERT ON public.lead_tasks
FOR EACH ROW
EXECUTE FUNCTION public.sync_task_to_imoview();

-- Trigger on UPDATE (task completed -> mark activity as done in Imoview)
CREATE TRIGGER trg_sync_task_complete_to_imoview
AFTER UPDATE ON public.lead_tasks
FOR EACH ROW
WHEN (NEW.status = 'done' AND OLD.status IS DISTINCT FROM 'done')
EXECUTE FUNCTION public.sync_task_to_imoview();
