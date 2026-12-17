
-- 1) RPC: create_marketing_request_with_tasks (atomic card + tasks + audit)
CREATE OR REPLACE FUNCTION public.create_marketing_request_with_tasks(
  p_title text,
  p_description text DEFAULT NULL,
  p_type text DEFAULT 'OTHER',
  p_channel text DEFAULT 'OTHER',
  p_priority text DEFAULT 'MEDIUM',
  p_due_date timestamptz DEFAULT NULL,
  p_tags text[] DEFAULT '{}',
  p_property_code text DEFAULT NULL,
  p_lead_id uuid DEFAULT NULL,
  p_tasks jsonb DEFAULT '[]'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _card_id uuid;
  _task jsonb;
BEGIN
  -- Validate caller is authenticated
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Insert card
  INSERT INTO public.marketing_cards (
    title, description, type, channel, priority, status,
    due_date, tags, property_code, lead_id, requester_id
  ) VALUES (
    p_title, p_description, p_type, p_channel, p_priority, 'BRIEFING',
    p_due_date, p_tags, p_property_code, p_lead_id, auth.uid()
  )
  RETURNING id INTO _card_id;

  -- Insert tasks
  FOR _task IN SELECT jsonb_array_elements(p_tasks) LOOP
    INSERT INTO public.marketing_tasks (card_id, title, task_type, status)
    VALUES (
      _card_id,
      _task->>'title',
      COALESCE(_task->>'task_type', 'OTHER'),
      'pending'
    );
  END LOOP;

  -- Audit event
  INSERT INTO public.audit_events (user_id, lead_id, action, metadata)
  VALUES (
    auth.uid(),
    p_lead_id,
    'MARKETING_REQUEST_CREATED',
    jsonb_build_object(
      'card_id', _card_id,
      'title', p_title,
      'type', p_type,
      'channel', p_channel,
      'property_code', p_property_code,
      'tasks_count', jsonb_array_length(p_tasks)
    )
  );

  RETURN _card_id;
END;
$$;

-- 2) Table: integration_sync_logs
CREATE TABLE IF NOT EXISTS public.integration_sync_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  integration text NOT NULL DEFAULT 'imoview',
  status text NOT NULL DEFAULT 'running',
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  items_processed integer NOT NULL DEFAULT 0,
  items_created integer NOT NULL DEFAULT 0,
  items_updated integer NOT NULL DEFAULT 0,
  items_errored integer NOT NULL DEFAULT 0,
  error_details jsonb DEFAULT '[]'::jsonb,
  triggered_by uuid
);

ALTER TABLE public.integration_sync_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage sync_logs"
  ON public.integration_sync_logs
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- 3) Update auto_distribute_lead to check updated_at freshness (90s)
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
BEGIN
  SELECT * INTO _lead
  FROM public.leads
  WHERE id = p_lead_id
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'lead_not_found');
  END IF;

  IF _lead.assigned_to IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_assigned');
  END IF;

  -- Only consider corretores whose presence was updated within 90 seconds
  SELECT cp.user_id INTO _corretor_id
  FROM public.corretor_presence cp
  JOIN public.user_roles ur ON ur.user_id = cp.user_id AND ur.role = 'corretor'
  WHERE cp.status = 'online'
    AND cp.updated_at >= (now() - interval '90 seconds')
    AND public.can_receive_lead(cp.user_id) = true
  ORDER BY RANDOM()
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'no_online_corretores',
      'message', 'Nenhum corretor online disponível. O lead permanece no pool.'
    );
  END IF;

  _quota := public.get_or_create_daily_quota(_corretor_id, CURRENT_DATE);
  _total_limit := _quota.base_limit + _quota.bonus_limit;

  UPDATE public.leads
  SET assigned_to = _corretor_id, updated_at = now()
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
      'total_limit',    _total_limit
    )
  );

  RETURN jsonb_build_object(
    'success',      true,
    'assigned_to',  _corretor_id,
    'lead_id',      p_lead_id,
    'quota',        row_to_json(_quota)
  );
END;
$$;
