
CREATE OR REPLACE FUNCTION public.sync_imoview_status_on_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _supabase_url text;
  _service_key text;
  _is_synced boolean;
BEGIN
  IF OLD.status = NEW.status THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.imoview_sync_map
    WHERE entity_type = 'lead' AND local_id = NEW.id
      AND imoview_id NOT IN ('', 'synced', 'dup-phone', 'unknown')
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
    RAISE WARNING '[sync_imoview_status] Missing SUPABASE_URL or SERVICE_ROLE_KEY';
    RETURN NEW;
  END IF;

  PERFORM net.http_post(
    url := _supabase_url || '/functions/v1/imoview-sync-lead-update',
    body := jsonb_build_object(
      'action', 'update_status',
      'lead_id', NEW.id
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || _service_key
    )
  );

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_imoview_status
  AFTER UPDATE OF status ON public.leads
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION sync_imoview_status_on_update();
