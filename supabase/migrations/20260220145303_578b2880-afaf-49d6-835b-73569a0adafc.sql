
-- Etapa 1: Corrigir release_next_lead com filtro de status 'novo'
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
  _pending_tasks jsonb;
BEGIN
  _quota := public.get_or_create_daily_quota(p_user_id, CURRENT_DATE);
  _total_limit := _quota.base_limit + _quota.bonus_limit;

  IF _quota.released_count >= _total_limit THEN
    SELECT jsonb_agg(jsonb_build_object(
      'id', lt.id, 'task_type', lt.task_type, 'lead_id', lt.lead_id, 'required_day_offset', lt.required_day_offset
    )) INTO _pending_tasks
    FROM public.lead_tasks lt
    WHERE lt.user_id = p_user_id AND lt.status = 'pending';

    RETURN jsonb_build_object(
      'success', false, 'error', 'quota_reached',
      'message', 'Cota diária atingida. Complete as tarefas pendentes para liberar mais leads.',
      'quota', row_to_json(_quota), 'pending_tasks', COALESCE(_pending_tasks, '[]'::jsonb)
    );
  END IF;

  -- FIX: Adicionado filtro l.status = 'novo'
  SELECT l.* INTO _lead
  FROM public.leads l
  WHERE l.assigned_to IS NULL
    AND l.status = 'novo'
    AND NOT EXISTS (
      SELECT 1 FROM public.lead_assignments la
      WHERE la.lead_id = l.id AND la.active = true
    )
  ORDER BY l.created_at ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false, 'error', 'no_leads_available',
      'message', 'Não há leads disponíveis no pool no momento. Aguarde novos leads chegarem.',
      'quota', row_to_json(_quota)
    );
  END IF;

  UPDATE public.leads SET assigned_to = p_user_id, updated_at = now() WHERE id = _lead.id;
  UPDATE public.lead_assignments SET active = false WHERE lead_id = _lead.id AND active = true;
  INSERT INTO public.lead_assignments (lead_id, user_id, active, assigned_at) VALUES (_lead.id, p_user_id, true, now());
  UPDATE public.daily_quota SET released_count = released_count + 1, updated_at = now()
    WHERE user_id = p_user_id AND date = CURRENT_DATE RETURNING * INTO _quota;

  INSERT INTO public.lead_tasks (lead_id, user_id, task_type, required_day_offset, status) VALUES
    (_lead.id, p_user_id, 'FIRST_MESSAGE_SENT', 0, 'pending'),
    (_lead.id, p_user_id, 'FOLLOWUP_SCHEDULED', 0, 'pending'),
    (_lead.id, p_user_id, 'OBJECTION_LOGGED', 1, 'pending'),
    (_lead.id, p_user_id, 'FOLLOWUP_DONE', 1, 'pending');

  INSERT INTO public.audit_events (user_id, lead_id, action, metadata) VALUES (
    p_user_id, _lead.id, 'LEAD_ASSIGNED',
    jsonb_build_object('released_count', _quota.released_count, 'total_limit', _total_limit, 'lead_name', _lead.name, 'lead_source', _lead.source)
  );

  INSERT INTO public.agent_scores (user_id, total_points, level, streak) VALUES (p_user_id, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;

  RETURN jsonb_build_object(
    'success', true, 'lead', row_to_json(_lead), 'quota', row_to_json(_quota), 'pending_tasks', '[]'::jsonb
  );
END;
$function$;

-- Etapa 2: Criar distribute_pool_leads() para auto-distribuição
CREATE OR REPLACE FUNCTION public.distribute_pool_leads()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _lead         public.leads;
  _corretor_id  uuid;
  _quota        public.daily_quota;
  _total_limit  int;
  _dist_mode    text;
  _distributed  int := 0;
  _failed       int := 0;
BEGIN
  SELECT (value #>> '{}') INTO _dist_mode FROM public.gamification_settings WHERE key = 'distribution_mode';
  _dist_mode := COALESCE(_dist_mode, 'merit');

  FOR _lead IN
    SELECT l.*
    FROM public.leads l
    WHERE l.assigned_to IS NULL
      AND l.status = 'novo'
      AND NOT EXISTS (SELECT 1 FROM public.lead_assignments la WHERE la.lead_id = l.id AND la.active = true)
    ORDER BY l.created_at ASC
    LIMIT 20
    FOR UPDATE SKIP LOCKED
  LOOP
    -- Find best available corretor
    IF _dist_mode = 'merit' THEN
      SELECT cp.user_id INTO _corretor_id
      FROM public.corretor_presence cp
      JOIN public.user_roles ur ON ur.user_id = cp.user_id AND ur.role = 'corretor'
      LEFT JOIN public.agent_scores ag ON ag.user_id = cp.user_id
      WHERE cp.status = 'online'
        AND cp.updated_at >= (now() - interval '90 seconds')
        AND public.can_receive_lead(cp.user_id) = true
      ORDER BY COALESCE(ag.total_points, 0) DESC, RANDOM()
      LIMIT 1;
    ELSE
      SELECT cp.user_id INTO _corretor_id
      FROM public.corretor_presence cp
      JOIN public.user_roles ur ON ur.user_id = cp.user_id AND ur.role = 'corretor'
      WHERE cp.status = 'online'
        AND cp.updated_at >= (now() - interval '90 seconds')
        AND public.can_receive_lead(cp.user_id) = true
      ORDER BY RANDOM()
      LIMIT 1;
    END IF;

    IF _corretor_id IS NULL THEN
      _failed := _failed + 1;
      CONTINUE;
    END IF;

    -- Assign
    UPDATE public.leads SET assigned_to = _corretor_id, updated_at = now() WHERE id = _lead.id;
    UPDATE public.lead_assignments SET active = false WHERE lead_id = _lead.id AND active = true;
    INSERT INTO public.lead_assignments (lead_id, user_id, active, assigned_at) VALUES (_lead.id, _corretor_id, true, now());

    _quota := public.get_or_create_daily_quota(_corretor_id, CURRENT_DATE);
    UPDATE public.daily_quota SET released_count = released_count + 1, updated_at = now()
      WHERE user_id = _corretor_id AND date = CURRENT_DATE RETURNING * INTO _quota;

    INSERT INTO public.lead_tasks (lead_id, user_id, task_type, required_day_offset, status) VALUES
      (_lead.id, _corretor_id, 'FIRST_MESSAGE_SENT', 0, 'pending'),
      (_lead.id, _corretor_id, 'FOLLOWUP_SCHEDULED', 0, 'pending'),
      (_lead.id, _corretor_id, 'OBJECTION_LOGGED', 1, 'pending'),
      (_lead.id, _corretor_id, 'FOLLOWUP_DONE', 1, 'pending');

    INSERT INTO public.agent_scores (user_id, total_points, level, streak) VALUES (_corretor_id, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;

    INSERT INTO public.audit_events (user_id, lead_id, action, metadata) VALUES (
      _corretor_id, _lead.id, 'LEAD_POOL_DISTRIBUTED',
      jsonb_build_object('lead_name', _lead.name, 'lead_source', _lead.source, 'distribution_mode', _dist_mode)
    );

    _distributed := _distributed + 1;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'distributed', _distributed, 'failed', _failed);
END;
$function$;
