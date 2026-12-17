
CREATE OR REPLACE FUNCTION public.sync_imoview_agent_on_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _supabase_url text;
  _service_key text;
  _is_synced boolean;
BEGIN
  IF NOT NEW.active THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.imoview_sync_map
    WHERE entity_type = 'lead' AND local_id = NEW.lead_id
      AND imoview_id NOT IN ('', 'synced', 'dup-phone')
  ) INTO _is_synced;

  IF NOT _is_synced THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.integration_imoview_settings WHERE enabled = true
  ) THEN
    RETURN NEW;
  END IF;

  SELECT decrypted_secret INTO _supabase_url FROM vault.decrypted_secrets WHERE name = 'SUPABASE_URL' LIMIT 1;
  SELECT decrypted_secret INTO _service_key FROM vault.decrypted_secrets WHERE name = 'SUPABASE_SERVICE_ROLE_KEY' LIMIT 1;

  IF _supabase_url IS NULL OR _service_key IS NULL THEN
    RAISE WARNING '[sync_imoview_agent] Missing SUPABASE_URL or SERVICE_ROLE_KEY';
    RETURN NEW;
  END IF;

  PERFORM net.http_post(
    url := _supabase_url || '/functions/v1/imoview-sync-lead-update',
    body := jsonb_build_object(
      'action', 'update_agent',
      'lead_id', NEW.lead_id,
      'new_agent_id', NEW.user_id
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || _service_key
    )
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_sync_imoview_agent_on_assignment ON public.lead_assignments;
CREATE TRIGGER trigger_sync_imoview_agent_on_assignment
  AFTER INSERT ON public.lead_assignments
  FOR EACH ROW
  WHEN (NEW.active = true)
  EXECUTE FUNCTION public.sync_imoview_agent_on_assignment();
