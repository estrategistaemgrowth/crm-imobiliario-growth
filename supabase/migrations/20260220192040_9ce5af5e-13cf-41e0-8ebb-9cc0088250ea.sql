
-- 1. Add department column to profiles
ALTER TABLE public.profiles
  ADD COLUMN department text NOT NULL DEFAULT 'vendas';

-- 2. Update auto_distribute_lead to filter by department = 'vendas'
CREATE OR REPLACE FUNCTION public.auto_distribute_lead(p_lead_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _lead          public.leads;
  _corretor_id   uuid;
  _quota         public.daily_quota;
  _total_limit   int;
  _dist_mode     text;
  _exclude_user  uuid;
BEGIN
  SELECT * INTO _lead
  FROM public.leads
  WHERE id = p_lead_id
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'lead_not_found');
  END IF;

  _exclude_user := _lead.assigned_to;

  UPDATE public.lead_tasks
  SET status = 'cancelled', updated_at = now()
  WHERE lead_id = p_lead_id
    AND status = 'pending';

  SELECT (value #>> '{}') INTO _dist_mode
  FROM public.gamification_settings
  WHERE key = 'distribution_mode';
  
  _dist_mode := COALESCE(_dist_mode, 'merit');

  -- PRIORITY 1: Corretor online with ZERO active leads (only vendas department)
  SELECT cp.user_id INTO _corretor_id
  FROM public.corretor_presence cp
  JOIN public.user_roles ur ON ur.user_id = cp.user_id AND ur.role = 'corretor'
  JOIN public.profiles p ON p.id = cp.user_id
  WHERE cp.status = 'online'
    AND cp.updated_at >= (now() - interval '90 seconds')
    AND p.department = 'vendas'
    AND public.can_receive_lead(cp.user_id) = true
    AND (_exclude_user IS NULL OR cp.user_id <> _exclude_user)
    AND NOT EXISTS (
      SELECT 1 FROM public.leads l2
      WHERE l2.assigned_to = cp.user_id
        AND l2.status IN ('novo', 'em_atendimento')
    )
  ORDER BY RANDOM()
  LIMIT 1;

  -- PRIORITY 2: Merit/Roleta (only vendas department)
  IF NOT FOUND THEN
    IF _dist_mode = 'merit' THEN
      SELECT cp.user_id INTO _corretor_id
      FROM public.corretor_presence cp
      JOIN public.user_roles ur ON ur.user_id = cp.user_id AND ur.role = 'corretor'
      JOIN public.profiles p ON p.id = cp.user_id
      LEFT JOIN public.agent_scores ag ON ag.user_id = cp.user_id
      WHERE cp.status = 'online'
        AND cp.updated_at >= (now() - interval '90 seconds')
        AND p.department = 'vendas'
        AND public.can_receive_lead(cp.user_id) = true
        AND (_exclude_user IS NULL OR cp.user_id <> _exclude_user)
      ORDER BY COALESCE(ag.total_points, 0) DESC, RANDOM()
      LIMIT 1;
    ELSE
      SELECT cp.user_id INTO _corretor_id
      FROM public.corretor_presence cp
      JOIN public.user_roles ur ON ur.user_id = cp.user_id AND ur.role = 'corretor'
      JOIN public.profiles p ON p.id = cp.user_id
      WHERE cp.status = 'online'
        AND cp.updated_at >= (now() - interval '90 seconds')
        AND p.department = 'vendas'
        AND public.can_receive_lead(cp.user_id) = true
        AND (_exclude_user IS NULL OR cp.user_id <> _exclude_user)
      ORDER BY RANDOM()
      LIMIT 1;
    END IF;
  END IF;

  IF NOT FOUND THEN
    UPDATE public.leads
    SET assigned_to = NULL, status = 'novo', updated_at = now()
    WHERE id = p_lead_id;

    UPDATE public.lead_assignments
    SET active = false
    WHERE lead_id = p_lead_id AND active = true;

    RETURN jsonb_build_object(
      'success', false,
      'error', 'no_online_corretores',
      'message', 'Nenhum corretor online disponível. O lead retornou ao pool.'
    );
  END IF;

  _quota := public.get_or_create_daily_quota(_corretor_id, CURRENT_DATE);
  _total_limit := _quota.base_limit + _quota.bonus_limit;

  UPDATE public.leads
  SET assigned_to = _corretor_id, status = 'novo', updated_at = now()
  WHERE id = p_lead_id;

  UPDATE public.lead_assignments
  SET active = false
  WHERE lead_id = p_lead_id AND active = true;

  INSERT INTO public.lead_assignments (lead_id, user_id, active, assigned_at)
  VALUES (p_lead_id, _corretor_id, true, now());

  UPDATE public.daily_quota
  SET released_count = released_count + 1, updated_at = now()
  WHERE user_id = _corretor_id AND date = CURRENT_DATE
  RETURNING * INTO _quota;

  INSERT INTO public.lead_tasks (lead_id, user_id, task_type, required_day_offset, status)
  VALUES
    (p_lead_id, _corretor_id, 'FIRST_MESSAGE_SENT',  0, 'pending'),
    (p_lead_id, _corretor_id, 'FOLLOWUP_SCHEDULED',  0, 'pending'),
    (p_lead_id, _corretor_id, 'OBJECTION_LOGGED',    1, 'pending'),
    (p_lead_id, _corretor_id, 'FOLLOWUP_DONE',       1, 'pending');

  INSERT INTO public.agent_scores (user_id, total_points, level, streak)
  VALUES (_corretor_id, 0, 1, 0)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.audit_events (user_id, lead_id, action, metadata)
  VALUES (
    _corretor_id,
    p_lead_id,
    'LEAD_AUTO_DISTRIBUTED',
    jsonb_build_object(
      'lead_name',      _lead.name,
      'lead_source',    _lead.source,
      'released_count', _quota.released_count,
      'total_limit',    _total_limit,
      'distribution_mode', _dist_mode,
      'previous_user',  _exclude_user,
      'priority',       CASE WHEN NOT EXISTS (
        SELECT 1 FROM public.leads l2
        WHERE l2.assigned_to = _corretor_id
          AND l2.status IN ('novo', 'em_atendimento')
          AND l2.id <> p_lead_id
      ) THEN 'empty_queue' ELSE 'merit' END
    )
  );

  RETURN jsonb_build_object(
    'success',      true,
    'assigned_to',  _corretor_id,
    'lead_id',      p_lead_id,
    'quota',        row_to_json(_quota),
    'distribution_mode', _dist_mode
  );
END;
$function$;

-- 3. Update distribute_pool_leads to filter by department = 'vendas'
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
    -- PRIORITY 1: Corretor with zero active leads (only vendas)
    SELECT cp.user_id INTO _corretor_id
    FROM public.corretor_presence cp
    JOIN public.user_roles ur ON ur.user_id = cp.user_id AND ur.role = 'corretor'
    JOIN public.profiles p ON p.id = cp.user_id
    WHERE cp.status = 'online'
      AND cp.updated_at >= (now() - interval '90 seconds')
      AND p.department = 'vendas'
      AND public.can_receive_lead(cp.user_id) = true
      AND NOT EXISTS (
        SELECT 1 FROM public.leads l2
        WHERE l2.assigned_to = cp.user_id
          AND l2.status IN ('novo', 'em_atendimento')
      )
    ORDER BY RANDOM()
    LIMIT 1;

    -- PRIORITY 2: Merit/Roleta (only vendas)
    IF _corretor_id IS NULL THEN
      IF _dist_mode = 'merit' THEN
        SELECT cp.user_id INTO _corretor_id
        FROM public.corretor_presence cp
        JOIN public.user_roles ur ON ur.user_id = cp.user_id AND ur.role = 'corretor'
        JOIN public.profiles p ON p.id = cp.user_id
        LEFT JOIN public.agent_scores ag ON ag.user_id = cp.user_id
        WHERE cp.status = 'online'
          AND cp.updated_at >= (now() - interval '90 seconds')
          AND p.department = 'vendas'
          AND public.can_receive_lead(cp.user_id) = true
        ORDER BY COALESCE(ag.total_points, 0) DESC, RANDOM()
        LIMIT 1;
      ELSE
        SELECT cp.user_id INTO _corretor_id
        FROM public.corretor_presence cp
        JOIN public.user_roles ur ON ur.user_id = cp.user_id AND ur.role = 'corretor'
        JOIN public.profiles p ON p.id = cp.user_id
        WHERE cp.status = 'online'
          AND cp.updated_at >= (now() - interval '90 seconds')
          AND p.department = 'vendas'
          AND public.can_receive_lead(cp.user_id) = true
        ORDER BY RANDOM()
        LIMIT 1;
      END IF;
    END IF;

    IF _corretor_id IS NULL THEN
      _failed := _failed + 1;
      CONTINUE;
    END IF;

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
