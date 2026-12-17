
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
  _exclude_user  uuid;
  _corretor_name text;
  _previous_name text;
  _target_dept   text := 'vendas';
  _prop_tx_type  text;
BEGIN
  SELECT * INTO _lead FROM public.leads WHERE id = p_lead_id FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'lead_not_found');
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
    UPDATE public.leads SET assigned_to = NULL, status = 'novo', first_contact_at = NULL, updated_at = now() WHERE id = p_lead_id;
    UPDATE public.lead_assignments SET active = false WHERE lead_id = p_lead_id AND active = true;
    RETURN jsonb_build_object('success', false, 'error', 'no_available_corretores',
      'message', 'Todos os corretores de ' || _target_dept || ' atingiram a cota. O lead retornou ao pool.');
  END IF;

  SELECT name INTO _corretor_name FROM public.profiles WHERE id = _corretor_id;

  _quota := public.get_or_create_daily_quota(_corretor_id, CURRENT_DATE);
  _total_limit := _quota.base_limit + _quota.bonus_limit;

  UPDATE public.leads SET assigned_to = _corretor_id, status = 'novo', first_contact_at = NULL, updated_at = now() WHERE id = p_lead_id;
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
      'assigned_to', _corretor_id, 'assigned_to_name', _corretor_name));

  RETURN jsonb_build_object('success', true, 'assigned_to', _corretor_id, 'lead_id', p_lead_id,
    'quota', row_to_json(_quota), 'distribution_mode', 'random', 'target_department', _target_dept);
END;
$function$;
