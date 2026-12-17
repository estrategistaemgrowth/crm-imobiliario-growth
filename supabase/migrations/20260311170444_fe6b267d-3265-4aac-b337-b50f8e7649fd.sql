
-- Trigger function to send push notification when a lead is assigned
CREATE OR REPLACE FUNCTION public.notify_lead_assigned()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
DECLARE
  _supabase_url text;
  _service_key text;
  _lead_name text;
  _lead_source text;
BEGIN
  -- Only fire on new active assignments
  IF NOT NEW.active THEN
    RETURN NEW;
  END IF;

  -- Get lead info
  SELECT name, source INTO _lead_name, _lead_source
  FROM public.leads WHERE id = NEW.lead_id;

  -- Get config from vault
  SELECT decrypted_secret INTO _supabase_url FROM vault.decrypted_secrets WHERE name = 'SUPABASE_URL' LIMIT 1;
  SELECT decrypted_secret INTO _service_key FROM vault.decrypted_secrets WHERE name = 'SUPABASE_SERVICE_ROLE_KEY' LIMIT 1;

  IF _supabase_url IS NULL OR _service_key IS NULL THEN
    RETURN NEW;
  END IF;

  -- Call send-push edge function via pg_net (non-blocking)
  PERFORM extensions.http_post(
    url := _supabase_url || '/functions/v1/send-push',
    body := jsonb_build_object(
      'user_id', NEW.user_id,
      'title', '🚀 Novo Lead Recebido!',
      'body', COALESCE(_lead_name, 'Novo lead') || ' — ' || COALESCE(_lead_source, 'manual'),
      'url', '/?leadId=' || NEW.lead_id,
      'tag', 'new-lead-' || NEW.lead_id
    )::text,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || _service_key
    )::jsonb
  );

  RETURN NEW;
END;
$function$;

-- Create trigger on lead_assignments
CREATE TRIGGER trg_notify_lead_assigned
  AFTER INSERT ON public.lead_assignments
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_lead_assigned();
