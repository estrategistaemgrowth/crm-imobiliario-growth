
-- 1. Update calculate_bonus_for_user to unlock 5 bonus slots when completion >= min_completion_pct (default 25%)
CREATE OR REPLACE FUNCTION public.calculate_bonus_for_user(_user_id uuid, _date date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _total_active INTEGER;
  _done_active  INTEGER;
  _pending      INTEGER;
  _pct          NUMERIC;
  _min_pct      NUMERIC;
  _settings     JSONB;
  _bonus        INTEGER := 0;
BEGIN
  -- Read min_completion_pct from gamification_settings (default 25%)
  SELECT value INTO _settings FROM public.gamification_settings WHERE key = 'quota';
  _min_pct := COALESCE((_settings->>'min_completion_pct')::numeric, 25);

  -- Count non-cancelled tasks for leads assigned today (D0)
  SELECT
    COUNT(*) FILTER (WHERE lt.status IN ('pending', 'done')),
    COUNT(*) FILTER (WHERE lt.status = 'done'),
    COUNT(*) FILTER (WHERE lt.status = 'pending')
  INTO _total_active, _done_active, _pending
  FROM public.lead_tasks lt
  JOIN public.leads l ON l.id = lt.lead_id
  WHERE lt.user_id = _user_id
    AND lt.required_day_offset = 0
    AND DATE(l.created_at) = _date;

  -- Calculate completion percentage
  IF _total_active > 0 THEN
    _pct := (_done_active::numeric / _total_active::numeric) * 100;
  ELSE
    _pct := 100;
  END IF;

  -- Grant bonus of 5 extra slots when completion rate >= threshold
  IF _pct >= _min_pct THEN
    _bonus := 5;
  END IF;

  RETURN _bonus;
END;
$function$;

-- 2. Update release_next_lead to enforce quota cap before releasing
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

  -- Recalculate bonus before checking quota
  _bonus := public.calculate_bonus_for_user(p_user_id, CURRENT_DATE);
  UPDATE public.daily_quota SET bonus_limit = _bonus, updated_at = now()
    WHERE user_id = p_user_id AND date = CURRENT_DATE RETURNING * INTO _quota;

  _total_limit := _quota.base_limit + _quota.bonus_limit;

  -- Enforce quota cap: cannot exceed base + bonus
  IF _quota.released_count >= _total_limit THEN
    RETURN jsonb_build_object('success', false, 'error', 'quota_reached',
      'message', 'Você atingiu o limite de ' || _total_limit || ' leads hoje. Complete mais tarefas para liberar novos slots.',
      'released_count', _quota.released_count,
      'total_limit', _total_limit,
      'quota', row_to_json(_quota));
  END IF;

  -- Read min_completion_pct from gamification_settings
  SELECT value INTO _settings FROM public.gamification_settings WHERE key = 'quota';
  _min_pct := COALESCE((_settings->>'min_completion_pct')::numeric, 25);

  -- Check task completion requirement (only applies beyond base_limit)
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
$function$;
