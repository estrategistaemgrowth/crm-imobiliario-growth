
-- Update release_next_lead to read min_completion_pct from gamification_settings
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
BEGIN
  _quota := public.get_or_create_daily_quota(p_user_id, CURRENT_DATE);
  _total_limit := _quota.base_limit + _quota.bonus_limit;

  -- Read min_completion_pct from gamification_settings
  SELECT value INTO _settings FROM public.gamification_settings WHERE key = 'quota';
  _min_pct := COALESCE((_settings->>'min_completion_pct')::numeric, 50);

  -- Check task completion requirement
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

-- Update get_or_create_daily_quota to read base_limit from gamification_settings
CREATE OR REPLACE FUNCTION public.get_or_create_daily_quota(_user_id uuid, _date date)
 RETURNS daily_quota
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _quota public.daily_quota;
  _settings jsonb;
  _base_limit int;
BEGIN
  SELECT * INTO _quota FROM public.daily_quota
  WHERE user_id = _user_id AND date = _date;

  IF NOT FOUND THEN
    -- Read base_limit from gamification_settings
    SELECT value INTO _settings FROM public.gamification_settings WHERE key = 'quota';
    _base_limit := COALESCE((_settings->>'base_limit')::int, 15);

    INSERT INTO public.daily_quota (user_id, date, base_limit)
    VALUES (_user_id, _date, _base_limit)
    RETURNING * INTO _quota;
  END IF;

  RETURN _quota;
END;
$function$;
