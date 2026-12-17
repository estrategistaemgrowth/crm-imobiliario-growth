
-- 1. Update default base_limit to 15
ALTER TABLE public.daily_quota ALTER COLUMN base_limit SET DEFAULT 15;

-- 2. Rewrite distribute_pool_leads: remove presence, random distribution
CREATE OR REPLACE FUNCTION public.distribute_pool_leads()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _lead         public.leads;
  _corretor_id  uuid;
  _quota        public.daily_quota;
  _dist_mode    text;
  _distributed  int := 0;
  _failed       int := 0;
BEGIN
  FOR _lead IN
    SELECT l.* FROM public.leads l
    WHERE l.assigned_to IS NULL AND l.status = 'novo'
      AND NOT EXISTS (SELECT 1 FROM public.lead_assignments la WHERE la.lead_id = l.id AND la.active = true)
    ORDER BY l.created_at ASC LIMIT 20 FOR UPDATE SKIP LOCKED
  LOOP
    -- Pick random corretor from vendas who can still receive leads (no presence check)
    SELECT ur.user_id INTO _corretor_id
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.role = 'corretor'
      AND p.department = 'vendas'
      AND public.can_receive_lead(ur.user_id) = true
    ORDER BY RANDOM() LIMIT 1;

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

    INSERT INTO public.agent_scores (user_id, total_points, level, streak) VALUES (_corretor_id, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;
    INSERT INTO public.audit_events (user_id, lead_id, action, metadata) VALUES (
      _corretor_id, _lead.id, 'LEAD_POOL_DISTRIBUTED',
      jsonb_build_object('lead_name', _lead.name, 'lead_source', _lead.source, 'distribution_mode', 'random'));

    _distributed := _distributed + 1;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'distributed', _distributed, 'failed', _failed);
END;
$$;

-- 3. Rewrite auto_distribute_lead: remove presence, keep quota rollback
CREATE OR REPLACE FUNCTION public.auto_distribute_lead(p_lead_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _lead          public.leads;
  _corretor_id   uuid;
  _quota         public.daily_quota;
  _total_limit   int;
  _exclude_user  uuid;
BEGIN
  SELECT * INTO _lead FROM public.leads WHERE id = p_lead_id FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'lead_not_found');
  END IF;

  _exclude_user := _lead.assigned_to;

  -- Rollback quota for the user losing this lead
  IF _exclude_user IS NOT NULL THEN
    UPDATE public.daily_quota
    SET released_count = GREATEST(released_count - 1, 0), updated_at = now()
    WHERE user_id = _exclude_user AND date = CURRENT_DATE;
  END IF;

  -- Cancel existing pending tasks
  UPDATE public.lead_tasks SET status = 'cancelled', updated_at = now()
  WHERE lead_id = p_lead_id AND status = 'pending';

  -- Pick random corretor (excluding previous, no presence check)
  SELECT ur.user_id INTO _corretor_id
  FROM public.user_roles ur
  JOIN public.profiles p ON p.id = ur.user_id
  WHERE ur.role = 'corretor'
    AND p.department = 'vendas'
    AND public.can_receive_lead(ur.user_id) = true
    AND (_exclude_user IS NULL OR ur.user_id <> _exclude_user)
  ORDER BY RANDOM() LIMIT 1;

  IF _corretor_id IS NULL THEN
    -- Try including previous user if no one else available
    SELECT ur.user_id INTO _corretor_id
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.role = 'corretor'
      AND p.department = 'vendas'
      AND public.can_receive_lead(ur.user_id) = true
    ORDER BY RANDOM() LIMIT 1;
  END IF;

  IF _corretor_id IS NULL THEN
    UPDATE public.leads SET assigned_to = NULL, status = 'novo', updated_at = now() WHERE id = p_lead_id;
    UPDATE public.lead_assignments SET active = false WHERE lead_id = p_lead_id AND active = true;
    RETURN jsonb_build_object('success', false, 'error', 'no_available_corretores',
      'message', 'Todos os corretores atingiram a cota. O lead retornou ao pool.');
  END IF;

  _quota := public.get_or_create_daily_quota(_corretor_id, CURRENT_DATE);
  _total_limit := _quota.base_limit + _quota.bonus_limit;

  UPDATE public.leads SET assigned_to = _corretor_id, status = 'novo', updated_at = now() WHERE id = p_lead_id;
  UPDATE public.lead_assignments SET active = false WHERE lead_id = p_lead_id AND active = true;
  INSERT INTO public.lead_assignments (lead_id, user_id, active, assigned_at) VALUES (p_lead_id, _corretor_id, true, now());

  UPDATE public.daily_quota SET released_count = released_count + 1, updated_at = now()
    WHERE user_id = _corretor_id AND date = CURRENT_DATE RETURNING * INTO _quota;

  INSERT INTO public.agent_scores (user_id, total_points, level, streak) VALUES (_corretor_id, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.audit_events (user_id, lead_id, action, metadata)
  VALUES (_corretor_id, p_lead_id, 'LEAD_AUTO_DISTRIBUTED',
    jsonb_build_object('lead_name', _lead.name, 'lead_source', _lead.source,
      'released_count', _quota.released_count, 'total_limit', _total_limit,
      'distribution_mode', 'random', 'previous_user', _exclude_user));

  RETURN jsonb_build_object('success', true, 'assigned_to', _corretor_id, 'lead_id', p_lead_id,
    'quota', row_to_json(_quota), 'distribution_mode', 'random');
END;
$$;

-- 4. Update release_next_lead: 25% task completion check, no presence
CREATE OR REPLACE FUNCTION public.release_next_lead(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _quota        public.daily_quota;
  _lead         public.leads;
  _total_limit  int;
  _total_tasks  int;
  _done_tasks   int;
  _pct          numeric;
BEGIN
  _quota := public.get_or_create_daily_quota(p_user_id, CURRENT_DATE);
  _total_limit := _quota.base_limit + _quota.bonus_limit;

  -- Check 25% task completion requirement
  SELECT COUNT(*), COUNT(*) FILTER (WHERE status = 'done')
  INTO _total_tasks, _done_tasks
  FROM public.lead_tasks
  WHERE user_id = p_user_id AND status IN ('pending', 'done');

  IF _total_tasks > 0 THEN
    _pct := (_done_tasks::numeric / _total_tasks::numeric) * 100;
  ELSE
    _pct := 100; -- No tasks = allowed
  END IF;

  IF _pct < 25 THEN
    RETURN jsonb_build_object('success', false, 'error', 'tasks_incomplete',
      'message', 'Complete pelo menos 25% das suas tarefas para solicitar mais leads.',
      'completion_pct', round(_pct, 1),
      'quota', row_to_json(_quota));
  END IF;

  SELECT l.* INTO _lead FROM public.leads l
  WHERE l.assigned_to IS NULL AND l.status = 'novo'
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
$$;

-- 5. Update get_or_create_daily_quota to use new default of 15
CREATE OR REPLACE FUNCTION public.get_or_create_daily_quota(_user_id uuid, _date date)
RETURNS daily_quota
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _quota public.daily_quota;
BEGIN
  SELECT * INTO _quota FROM public.daily_quota
  WHERE user_id = _user_id AND date = _date;

  IF NOT FOUND THEN
    INSERT INTO public.daily_quota (user_id, date, base_limit)
    VALUES (_user_id, _date, 15)
    RETURNING * INTO _quota;
  END IF;

  RETURN _quota;
END;
$$;

-- 6. Simplify can_receive_lead (no presence check needed)
CREATE OR REPLACE FUNCTION public.can_receive_lead(_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _quota public.daily_quota;
BEGIN
  _quota := public.get_or_create_daily_quota(_user_id, CURRENT_DATE);
  RETURN _quota.released_count < (_quota.base_limit + _quota.bonus_limit);
END;
$$;
