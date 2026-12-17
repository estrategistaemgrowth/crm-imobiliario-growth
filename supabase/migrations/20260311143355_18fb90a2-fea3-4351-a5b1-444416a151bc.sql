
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
  _agent_name   text;
BEGIN
  -- Get agent name for audit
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
    -- Cancel pending tasks
    UPDATE public.lead_tasks SET status = 'cancelled', updated_at = now()
    WHERE lead_id = _lead.id AND status = 'pending';

    -- Find available active corretor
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
      -- No available corretor, return to pool
      UPDATE public.leads SET assigned_to = NULL, status = 'novo', updated_at = now() WHERE id = _lead.id;
      UPDATE public.lead_assignments SET active = false WHERE lead_id = _lead.id AND active = true;
      _returned := _returned + 1;
    ELSE
      -- Assign to new corretor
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

    -- Decrement paused agent quota
    UPDATE public.daily_quota
    SET released_count = GREATEST(released_count - 1, 0), updated_at = now()
    WHERE user_id = p_agent_id AND date = CURRENT_DATE;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'distributed', _distributed, 'returned_to_pool', _returned);
END;
$function$;
