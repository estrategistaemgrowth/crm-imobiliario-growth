
-- Fix all 4 trigger functions: change extensions.http_post → net.http_post
-- and fix body type from ::text to ::jsonb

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
  IF NEW.task_type <> 'FIRST_MESSAGE_SENT' THEN
    RETURN NEW;
  END IF;
  IF NEW.status <> 'done' OR NOT (OLD.status IS DISTINCT FROM 'done') THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.imoview_sync_map
    WHERE entity_type = 'lead' AND local_id = NEW.lead_id
  ) INTO _already_synced;

  IF _already_synced THEN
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
    RAISE WARNING '[trigger_imoview_sync] Missing SUPABASE_URL or SERVICE_ROLE_KEY';
    RETURN NEW;
  END IF;

  PERFORM net.http_post(
    url := _supabase_url || '/functions/v1/imoview-sync',
    body := jsonb_build_object('lead_id', NEW.lead_id, 'internal_trigger', true),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || _service_key
    )
  );

  RETURN NEW;
END;
$function$;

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
  IF NOT NEW.active THEN
    RETURN NEW;
  END IF;

  SELECT name, source INTO _lead_name, _lead_source
  FROM public.leads WHERE id = NEW.lead_id;

  SELECT decrypted_secret INTO _supabase_url FROM vault.decrypted_secrets WHERE name = 'SUPABASE_URL' LIMIT 1;
  SELECT decrypted_secret INTO _service_key FROM vault.decrypted_secrets WHERE name = 'SUPABASE_SERVICE_ROLE_KEY' LIMIT 1;

  IF _supabase_url IS NULL OR _service_key IS NULL THEN
    RETURN NEW;
  END IF;

  PERFORM net.http_post(
    url := _supabase_url || '/functions/v1/send-push',
    body := jsonb_build_object(
      'user_id', NEW.user_id,
      'title', '🚀 Novo Lead Recebido!',
      'body', COALESCE(_lead_name, 'Novo lead') || ' — ' || COALESCE(_lead_source, 'manual'),
      'url', '/?leadId=' || NEW.lead_id,
      'tag', 'new-lead-' || NEW.lead_id
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || _service_key
    )
  );

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_visit_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _agent_id uuid;
  _list_title text;
  _supabase_url text;
  _service_key text;
BEGIN
  SELECT agent_id, title INTO _agent_id, _list_title
  FROM public.property_lists WHERE id = NEW.list_id;

  IF _agent_id IS NULL THEN RETURN NEW; END IF;

  SELECT decrypted_secret INTO _supabase_url FROM vault.decrypted_secrets WHERE name = 'SUPABASE_URL' LIMIT 1;
  SELECT decrypted_secret INTO _service_key FROM vault.decrypted_secrets WHERE name = 'SUPABASE_SERVICE_ROLE_KEY' LIMIT 1;

  IF _supabase_url IS NULL OR _service_key IS NULL THEN RETURN NEW; END IF;

  PERFORM net.http_post(
    url := _supabase_url || '/functions/v1/send-push',
    body := jsonb_build_object(
      'user_id', _agent_id,
      'title', '📋 Solicitação de Visita!',
      'body', NEW.client_name || ' quer visitar imóvel ' || NEW.property_code || ' (' || COALESCE(_list_title, 'lista') || ')',
      'url', '/properties?tab=lists',
      'tag', 'visit-request-' || NEW.id
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || _service_key
    )
  );

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sync_task_to_imoview()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _action text;
  _supabase_url text;
  _service_key text;
BEGIN
  IF NEW.task_type NOT IN ('FIRST_MESSAGE_SENT', 'FOLLOWUP_SCHEDULED', 'VISIT_SCHEDULED', 'OBJECTION_LOGGED', 'FOLLOWUP_DONE') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    _action := 'create';
  ELSIF TG_OP = 'UPDATE' AND NEW.status = 'done' AND (OLD.status IS DISTINCT FROM 'done') THEN
    _action := 'complete';
  ELSE
    RETURN NEW;
  END IF;

  SELECT decrypted_secret INTO _supabase_url FROM vault.decrypted_secrets WHERE name = 'SUPABASE_URL' LIMIT 1;
  SELECT decrypted_secret INTO _service_key FROM vault.decrypted_secrets WHERE name = 'SUPABASE_SERVICE_ROLE_KEY' LIMIT 1;

  IF _supabase_url IS NULL OR _service_key IS NULL THEN
    RAISE WARNING '[sync_task_to_imoview] Missing SUPABASE_URL or SERVICE_ROLE_KEY';
    RETURN NEW;
  END IF;

  PERFORM net.http_post(
    url := _supabase_url || '/functions/v1/imoview-sync-activities',
    body := jsonb_build_object('action', _action, 'task_id', NEW.id),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || _service_key
    )
  );

  RETURN NEW;
END;
$function$;
