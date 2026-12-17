
-- Trigger function: when FIRST_MESSAGE_SENT is completed, sync lead to Imoview
CREATE OR REPLACE FUNCTION public.trigger_imoview_sync_on_first_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _supabase_url text;
  _service_key text;
  _already_synced boolean;
BEGIN
  -- Only fire when FIRST_MESSAGE_SENT transitions to done
  IF NEW.task_type <> 'FIRST_MESSAGE_SENT' THEN
    RETURN NEW;
  END IF;
  IF NEW.status <> 'done' OR NOT (OLD.status IS DISTINCT FROM 'done') THEN
    RETURN NEW;
  END IF;

  -- Check if lead is already synced
  SELECT EXISTS (
    SELECT 1 FROM public.imoview_sync_map
    WHERE entity_type = 'lead' AND local_id = NEW.lead_id
  ) INTO _already_synced;

  IF _already_synced THEN
    RETURN NEW;
  END IF;

  -- Check if imoview integration is enabled
  IF NOT EXISTS (
    SELECT 1 FROM public.integration_imoview_settings WHERE enabled = true
  ) THEN
    RETURN NEW;
  END IF;

  -- Get config from vault
  SELECT decrypted_secret INTO _supabase_url FROM vault.decrypted_secrets WHERE name = 'SUPABASE_URL' LIMIT 1;
  SELECT decrypted_secret INTO _service_key FROM vault.decrypted_secrets WHERE name = 'SUPABASE_SERVICE_ROLE_KEY' LIMIT 1;

  IF _supabase_url IS NULL OR _service_key IS NULL THEN
    RAISE WARNING '[trigger_imoview_sync] Missing SUPABASE_URL or SERVICE_ROLE_KEY';
    RETURN NEW;
  END IF;

  -- Call imoview-sync edge function via pg_net
  PERFORM extensions.http_post(
    url := _supabase_url || '/functions/v1/imoview-sync',
    body := jsonb_build_object('lead_id', NEW.lead_id, 'internal_trigger', true)::text,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || _service_key
    )::jsonb
  );

  RETURN NEW;
END;
$function$;

-- Create trigger on lead_tasks
CREATE TRIGGER trg_imoview_sync_on_first_message
  BEFORE UPDATE ON public.lead_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.trigger_imoview_sync_on_first_message();
