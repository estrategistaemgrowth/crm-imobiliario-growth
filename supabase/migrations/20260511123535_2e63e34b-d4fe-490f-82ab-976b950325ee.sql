
-- 1) Notificação: incluir nome do lead no título e ignorar leads sem telefone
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
  _first_name text;
BEGIN
  IF NOT NEW.active THEN
    RETURN NEW;
  END IF;

  SELECT name, source, phone INTO _lead_name, _lead_source, _lead_phone
  FROM public.leads WHERE id = NEW.lead_id;

  -- Não notificar leads sem telefone válido (evita distribuir Nº oculto)
  IF _lead_phone IS NULL OR _lead_phone = '' OR _lead_phone ~ '\d+@lid' THEN
    RETURN NEW;
  END IF;

  SELECT decrypted_secret INTO _supabase_url FROM vault.decrypted_secrets WHERE name = 'SUPABASE_URL' LIMIT 1;
  SELECT decrypted_secret INTO _service_key FROM vault.decrypted_secrets WHERE name = 'SUPABASE_SERVICE_ROLE_KEY' LIMIT 1;

  IF _supabase_url IS NULL OR _service_key IS NULL THEN
    RETURN NEW;
  END IF;

  -- Primeiro nome do lead para título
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

-- 2) release_next_lead: pular leads sem telefone válido
CREATE OR REPLACE FUNCTION public.release_next_lead(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _quota        public.daily_quota;
  _lead         public.leads;
  _total_limit  int;
  _total_tasks  int;
  _done_tasks   int;
  _pct          numeric;
  _min_pct      numeric;
  _settings     jsonb;
  _bonus        int;
BEGIN
  _quota := public.get_or_create_daily_quota(p_user_id, CURRENT_DATE);

  _bonus := public.calculate_bonus_for_user(p_user_id, CURRENT_DATE);
  UPDATE public.daily_quota SET bonus_limit = _bonus, updated_at = now()
    WHERE user_id = p_user_id AND date = CURRENT_DATE RETURNING * INTO _quota;

  _total_limit := _quota.base_limit + _quota.bonus_limit;

  IF _quota.released_count >= _total_limit THEN
    RETURN jsonb_build_object('success', false, 'error', 'quota_reached',
      'message', 'Você atingiu o limite de ' || _total_limit || ' leads hoje. Complete mais tarefas para liberar novos slots.',
      'released_count', _quota.released_count,
      'total_limit', _total_limit,
      'quota', row_to_json(_quota));
  END IF;

  SELECT value INTO _settings FROM public.gamification_settings WHERE key = 'quota';
  _min_pct := COALESCE((_settings->>'min_completion_pct')::numeric, 50);

  IF _quota.released_count >= _quota.base_limit THEN
    SELECT COUNT(*), COUNT(*) FILTER (WHERE status = 'done')
    INTO _total_tasks, _done_tasks
    FROM public.lead_tasks
    WHERE user_id = p_user_id AND status IN ('pending', 'done');

    IF _total_tasks > 0 THEN
      _pct := (_done_tasks::numeric / _total_tasks::numeric) * 100;
    ELSE
      _pct := 100;
    END IF;

    IF _pct < _min_pct THEN
      RETURN jsonb_build_object('success', false, 'error', 'tasks_incomplete',
        'message', 'Complete pelo menos ' || _min_pct || '% das suas tarefas para solicitar mais leads.',
        'completion_pct', round(_pct, 1),
        'quota', row_to_json(_quota));
    END IF;
  END IF;

  -- Apenas leads COM telefone válido (sem @lid e sem nulos)
  SELECT l.* INTO _lead FROM public.leads l
  WHERE l.assigned_to IS NULL AND l.status = 'novo'
    AND l.phone IS NOT NULL AND l.phone <> '' AND l.phone !~ '\d+@lid'
    AND NOT EXISTS (SELECT 1 FROM public.lead_assignments la WHERE la.lead_id = l.id AND la.active = true)
  ORDER BY l.created_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_leads_available',
      'message', 'Não há leads disponíveis no pool no momento.',
      'quota', row_to_json(_quota));
  END IF;

  UPDATE public.leads SET assigned_to = p_user_id, updated_at = now() WHERE id = _lead.id;
  UPDATE public.lead_assignments SET active = false WHERE lead_id = _lead.id AND active = true;
  INSERT INTO public.lead_assignments (lead_id, user_id, active, assigned_at) VALUES (_lead.id, p_user_id, true, now());
  UPDATE public.daily_quota SET released_count = released_count + 1, updated_at = now()
    WHERE user_id = p_user_id AND date = CURRENT_DATE RETURNING * INTO _quota;

  INSERT INTO public.audit_events (user_id, lead_id, action, metadata) VALUES (
    p_user_id, _lead.id, 'LEAD_ASSIGNED',
    jsonb_build_object('released_count', _quota.released_count, 'total_limit', _total_limit,
      'lead_name', _lead.name, 'lead_source', _lead.source, 'mode', 'manual_request'));

  INSERT INTO public.agent_scores (user_id, total_points, level, streak) VALUES (p_user_id, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;

  RETURN jsonb_build_object('success', true, 'lead', row_to_json(_lead), 'quota', row_to_json(_quota));
END;
$function$;

-- 3) redistribute_paused_agent_leads: pular leads sem telefone (deixar no pool)
CREATE OR REPLACE FUNCTION public.redistribute_paused_agent_leads(p_agent_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _lead         public.leads;
  _corretor_id  uuid;
  _quota        public.daily_quota;
  _distributed  int := 0;
  _returned     int := 0;
  _skipped_no_phone int := 0;
  _agent_name   text;
BEGIN
  SELECT name INTO _agent_name FROM public.profiles WHERE id = p_agent_id;

  FOR _lead IN
    SELECT l.* FROM public.leads l
    WHERE l.assigned_to = p_agent_id
      AND l.status = 'novo'
      AND l.first_contact_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.lead_tasks lt
        WHERE lt.lead_id = l.id AND lt.task_type = 'FIRST_MESSAGE_SENT' AND lt.status = 'done'
      )
    ORDER BY l.created_at ASC
    FOR UPDATE SKIP LOCKED
  LOOP
    -- Lead sem telefone válido: devolve ao pool sem distribuir
    IF _lead.phone IS NULL OR _lead.phone = '' OR _lead.phone ~ '\d+@lid' THEN
      UPDATE public.leads SET assigned_to = NULL, status = 'novo', updated_at = now() WHERE id = _lead.id;
      UPDATE public.lead_assignments SET active = false WHERE lead_id = _lead.id AND active = true;
      UPDATE public.lead_tasks SET status = 'cancelled', updated_at = now()
        WHERE lead_id = _lead.id AND status = 'pending';
      UPDATE public.daily_quota
        SET released_count = GREATEST(released_count - 1, 0), updated_at = now()
        WHERE user_id = p_agent_id AND date = CURRENT_DATE;
      _skipped_no_phone := _skipped_no_phone + 1;
      CONTINUE;
    END IF;

    UPDATE public.lead_tasks SET status = 'cancelled', updated_at = now()
    WHERE lead_id = _lead.id AND status = 'pending';

    SELECT ur.user_id INTO _corretor_id
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.role = 'corretor'
      AND p.department = 'vendas'
      AND p.receives_leads = true
      AND ur.user_id <> p_agent_id
      AND public.can_receive_lead(ur.user_id) = true
    ORDER BY RANDOM() LIMIT 1;

    IF _corretor_id IS NULL THEN
      UPDATE public.leads SET assigned_to = NULL, status = 'novo', updated_at = now() WHERE id = _lead.id;
      UPDATE public.lead_assignments SET active = false WHERE lead_id = _lead.id AND active = true;
      _returned := _returned + 1;
    ELSE
      UPDATE public.leads SET assigned_to = _corretor_id, status = 'novo', updated_at = now() WHERE id = _lead.id;
      UPDATE public.lead_assignments SET active = false WHERE lead_id = _lead.id AND active = true;
      INSERT INTO public.lead_assignments (lead_id, user_id, active, assigned_at) VALUES (_lead.id, _corretor_id, true, now());

      _quota := public.get_or_create_daily_quota(_corretor_id, CURRENT_DATE);
      UPDATE public.daily_quota SET released_count = released_count + 1, updated_at = now()
        WHERE user_id = _corretor_id AND date = CURRENT_DATE;

      INSERT INTO public.agent_scores (user_id, total_points, level, streak) VALUES (_corretor_id, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;

      INSERT INTO public.audit_events (user_id, lead_id, action, metadata)
      VALUES (_corretor_id, _lead.id, 'LEAD_AUTO_DISTRIBUTED',
        jsonb_build_object('lead_name', _lead.name, 'lead_source', _lead.source,
          'distribution_mode', 'agent_paused', 'previous_user', p_agent_id,
          'previous_user_name', _agent_name));

      _distributed := _distributed + 1;
    END IF;

    UPDATE public.daily_quota
    SET released_count = GREATEST(released_count - 1, 0), updated_at = now()
    WHERE user_id = p_agent_id AND date = CURRENT_DATE;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'distributed', _distributed,
    'returned_to_pool', _returned, 'skipped_no_phone', _skipped_no_phone);
END;
$function$;
