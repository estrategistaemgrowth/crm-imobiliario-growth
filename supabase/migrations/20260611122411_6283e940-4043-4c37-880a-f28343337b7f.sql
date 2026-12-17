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
  _lead_phone text;
  _lead_status text;
  _lead_category text;
  _property_code text;
  _property_transaction_type text;
  _first_name text;
BEGIN
  IF NOT NEW.active THEN
    RETURN NEW;
  END IF;

  SELECT name, source, phone, status, lead_category, property_code
  INTO _lead_name, _lead_source, _lead_phone, _lead_status, _lead_category, _property_code
  FROM public.leads
  WHERE id = NEW.lead_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF _lead_phone IS NULL
     OR btrim(_lead_phone) = ''
     OR _lead_phone ~* '@lid$'
     OR regexp_replace(_lead_phone, '\D', '', 'g') !~ '^\d{10,13}$'
     OR _lead_status = 'perdido'
     OR lower(COALESCE(_lead_category, '')) IN ('locacao', 'locação')
  THEN
    RETURN NEW;
  END IF;

  IF _property_code IS NOT NULL AND btrim(_property_code) <> '' THEN
    SELECT transaction_type
    INTO _property_transaction_type
    FROM public.imoview_properties
    WHERE imoview_code = _property_code
      AND status = 'active'
    LIMIT 1;

    IF lower(COALESCE(_property_transaction_type, '')) IN ('aluguel', 'locacao', 'locação') THEN
      RETURN NEW;
    END IF;
  END IF;

  SELECT decrypted_secret INTO _supabase_url
  FROM vault.decrypted_secrets
  WHERE name = 'SUPABASE_URL'
  LIMIT 1;

  SELECT decrypted_secret INTO _service_key
  FROM vault.decrypted_secrets
  WHERE name = 'SUPABASE_SERVICE_ROLE_KEY'
  LIMIT 1;

  IF _supabase_url IS NULL OR _service_key IS NULL THEN
    RETURN NEW;
  END IF;

  _first_name := split_part(COALESCE(_lead_name, 'Novo lead'), ' ', 1);

  PERFORM net.http_post(
    url := _supabase_url || '/functions/v1/send-push',
    body := jsonb_build_object(
      'user_id', NEW.user_id,
      'title', '🚀 Novo Lead: ' || _first_name,
      'body', COALESCE(_lead_name, 'Novo lead') || ' — ' || COALESCE(_lead_source, 'manual'),
      'url', '/?leadId=' || NEW.lead_id,
      'tag', 'new-lead-' || NEW.lead_id
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || _service_key
    )
  );

  PERFORM net.http_post(
    url := _supabase_url || '/functions/v1/notify-agent-whatsapp',
    body := jsonb_build_object(
      'user_id', NEW.user_id,
      'lead_name', COALESCE(_lead_name, 'Novo lead'),
      'lead_source', COALESCE(_lead_source, 'manual')
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || _service_key
    )
  );

  RETURN NEW;
END;
$function$;