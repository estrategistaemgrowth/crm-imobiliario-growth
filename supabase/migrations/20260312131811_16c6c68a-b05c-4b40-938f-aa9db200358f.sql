
-- FIX 1: Rewrite transfer_lead to preserve attendance state
-- If the lead already has FIRST_MESSAGE_SENT done, keep em_atendimento status and set first_contact_at
CREATE OR REPLACE FUNCTION public.transfer_lead(
  p_lead_id uuid,
  p_to_user_id uuid,
  p_by_user_id uuid,
  p_to_name text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _lead public.leads;
  _has_first_msg boolean;
  _new_status text;
BEGIN
  -- Lock lead row
  SELECT * INTO _lead FROM public.leads WHERE id = p_lead_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'lead_not_found');
  END IF;

  -- Check if this lead has already been contacted (FIRST_MESSAGE_SENT done)
  SELECT EXISTS(
    SELECT 1 FROM public.lead_tasks
    WHERE lead_id = p_lead_id
      AND task_type = 'FIRST_MESSAGE_SENT'
      AND status = 'done'
  ) INTO _has_first_msg;

  -- Determine the correct status after transfer
  IF _has_first_msg OR _lead.first_contact_at IS NOT NULL THEN
    _new_status := 'em_atendimento';
  ELSE
    _new_status := COALESCE(_lead.status, 'novo');
  END IF;

  -- Update lead owner, preserving first_contact_at if already set
  UPDATE public.leads
  SET assigned_to = p_to_user_id,
      status = _new_status,
      first_contact_at = CASE
        WHEN _has_first_msg AND first_contact_at IS NULL THEN now()
        ELSE first_contact_at
      END,
      updated_at = now()
  WHERE id = p_lead_id;

  -- Deactivate old assignments
  UPDATE public.lead_assignments
  SET active = false
  WHERE lead_id = p_lead_id AND active = true;

  -- Insert new assignment
  INSERT INTO public.lead_assignments (lead_id, user_id, active, assigned_at)
  VALUES (p_lead_id, p_to_user_id, true, now());

  -- Audit event
  INSERT INTO public.audit_events (user_id, lead_id, action, metadata)
  VALUES (p_by_user_id, p_lead_id, 'LEAD_TRANSFERRED',
    jsonb_build_object(
      'to_user', p_to_user_id,
      'to_name', COALESCE(p_to_name, ''),
      'from_user', _lead.assigned_to,
      'preserved_status', _new_status,
      'had_first_message', _has_first_msg
    ));

  RETURN jsonb_build_object('success', true, 'lead_id', p_lead_id, 'assigned_to', p_to_user_id, 'status', _new_status);
END;
$$;

-- FIX 2: Rewrite auto_distribute_lead to NOT reset first_contact_at when lead was already attended
-- Also add a hard guard: skip if lead has FIRST_MESSAGE_SENT done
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
  _corretor_name text;
  _previous_name text;
  _target_dept   text := 'vendas';
  _prop_tx_type  text;
  _has_first_msg boolean;
  _assignment_count int;
BEGIN
  SELECT * INTO _lead FROM public.leads WHERE id = p_lead_id FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'lead_not_found');
  END IF;

  -- GUARD 1: If lead already has first contact, do NOT redistribute
  IF _lead.first_contact_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_contacted',
      'message', 'Lead já foi contatado. Não pode ser redistribuído automaticamente.');
  END IF;

  -- GUARD 2: If lead has FIRST_MESSAGE_SENT task done, do NOT redistribute
  SELECT EXISTS(
    SELECT 1 FROM public.lead_tasks
    WHERE lead_id = p_lead_id
      AND task_type = 'FIRST_MESSAGE_SENT'
      AND status = 'done'
  ) INTO _has_first_msg;

  IF _has_first_msg THEN
    -- Auto-fix: set the first_contact_at that should have been set
    UPDATE public.leads SET first_contact_at = now(), status = 'em_atendimento', updated_at = now()
    WHERE id = p_lead_id;
    RETURN jsonb_build_object('success', false, 'error', 'already_contacted',
      'message', 'Lead já teve 1ª mensagem enviada. Status corrigido para em_atendimento.');
  END IF;

  -- GUARD 3: Max reassignment count (prevents infinite loops)
  SELECT count(*) INTO _assignment_count
  FROM public.lead_assignments WHERE lead_id = p_lead_id;

  IF _assignment_count >= 5 THEN
    RETURN jsonb_build_object('success', false, 'error', 'max_reassignments',
      'message', 'Lead atingiu o limite máximo de redistribuições (' || _assignment_count || ').');
  END IF;

  -- Determine target department based on property transaction type
  IF _lead.property_code IS NOT NULL AND _lead.property_code <> '' THEN
    SELECT transaction_type INTO _prop_tx_type
    FROM public.imoview_properties
    WHERE imoview_code = _lead.property_code AND status = 'active'
    LIMIT 1;

    IF _prop_tx_type = 'Aluguel' THEN
      RETURN jsonb_build_object('success', false, 'error', 'rental_lead',
        'message', 'Lead de locação não entra na distribuição de vendas.');
    END IF;
  END IF;

  IF _lead.lead_category = 'locacao' THEN
    RETURN jsonb_build_object('success', false, 'error', 'rental_lead',
      'message', 'Lead de locação não entra na distribuição de vendas.');
  END IF;

  _exclude_user := _lead.assigned_to;

  IF _exclude_user IS NOT NULL THEN
    SELECT name INTO _previous_name FROM public.profiles WHERE id = _exclude_user;
    UPDATE public.daily_quota
    SET released_count = GREATEST(released_count - 1, 0), updated_at = now()
    WHERE user_id = _exclude_user AND date = CURRENT_DATE;
  END IF;

  UPDATE public.lead_tasks SET status = 'cancelled', updated_at = now()
  WHERE lead_id = p_lead_id AND status = 'pending';

  SELECT ur.user_id INTO _corretor_id
  FROM public.user_roles ur
  JOIN public.profiles p ON p.id = ur.user_id
  WHERE ur.role = 'corretor'
    AND p.department = _target_dept
    AND public.can_receive_lead(ur.user_id) = true
    AND (_exclude_user IS NULL OR ur.user_id <> _exclude_user)
  ORDER BY RANDOM() LIMIT 1;

  IF _corretor_id IS NULL THEN
    SELECT ur.user_id INTO _corretor_id
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.role = 'corretor'
      AND p.department = _target_dept
      AND public.can_receive_lead(ur.user_id) = true
    ORDER BY RANDOM() LIMIT 1;
  END IF;

  IF _corretor_id IS NULL THEN
    UPDATE public.leads SET assigned_to = NULL, status = 'novo', updated_at = now() WHERE id = p_lead_id;
    UPDATE public.lead_assignments SET active = false WHERE lead_id = p_lead_id AND active = true;
    RETURN jsonb_build_object('success', false, 'error', 'no_available_corretores',
      'message', 'Todos os corretores de ' || _target_dept || ' atingiram a cota. O lead retornou ao pool.');
  END IF;

  SELECT name INTO _corretor_name FROM public.profiles WHERE id = _corretor_id;

  _quota := public.get_or_create_daily_quota(_corretor_id, CURRENT_DATE);
  _total_limit := _quota.base_limit + _quota.bonus_limit;

  -- Update lead: keep status as novo but do NOT touch first_contact_at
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
      'distribution_mode', 'random', 'target_department', _target_dept,
      'property_transaction_type', _prop_tx_type,
      'previous_user', _exclude_user, 'previous_user_name', _previous_name,
      'assigned_to', _corretor_id, 'assigned_to_name', _corretor_name,
      'assignment_count', _assignment_count + 1));

  RETURN jsonb_build_object('success', true, 'assigned_to', _corretor_id, 'lead_id', p_lead_id,
    'quota', row_to_json(_quota), 'distribution_mode', 'random', 'target_department', _target_dept);
END;
$$;
