CREATE OR REPLACE FUNCTION public.auto_distribute_lead(p_lead_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _lead               public.leads;
  _corretor_id        uuid;
  _quota              public.daily_quota;
  _total_limit        int;
  _exclude_users      uuid[];
  _corretor_name      text;
  _previous_name      text;
  _target_dept        text := 'vendas';
  _prop_tx_type       text;
  _has_first_msg      boolean;
  _assignment_count   int;
  _matched_pref_keyword text;
  _min_priority       int;
  _cycle_started_at   timestamptz;
BEGIN
  SELECT * INTO _lead FROM public.leads WHERE id = p_lead_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'lead_not_found');
  END IF;

  IF _lead.phone IS NULL OR _lead.phone = '' OR _lead.phone ~ '\d+@lid' THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_phone',
      'message', 'Lead sem telefone válido. Aguardando resolução manual.');
  END IF;

  IF _lead.first_contact_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_contacted',
      'message', 'Lead já foi contatado. Não pode ser redistribuído automaticamente.');
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM public.lead_tasks
    WHERE lead_id = p_lead_id AND task_type = 'FIRST_MESSAGE_SENT' AND status = 'done'
  ) INTO _has_first_msg;

  IF _has_first_msg THEN
    UPDATE public.leads SET first_contact_at = now(), status = 'em_atendimento', updated_at = now()
    WHERE id = p_lead_id;
    RETURN jsonb_build_object('success', false, 'error', 'already_contacted',
      'message', 'Lead já teve 1ª mensagem enviada. Status corrigido para em_atendimento.');
  END IF;

  -- Each reactivation starts a fresh SLA/distribution cycle. Historical
  -- assignments remain available for auditing but no longer consume the
  -- six-attempt limit of the current opportunity.
  SELECT COALESCE(MAX(ae.created_at), '-infinity'::timestamptz)
  INTO _cycle_started_at
  FROM public.audit_events ae
  WHERE ae.lead_id = p_lead_id
    AND ae.action IN ('LEAD_REACTIVATED_WHATSAPP', 'INTAKE_REACTIVATED');

  SELECT COUNT(*) INTO _assignment_count
  FROM public.lead_assignments
  WHERE lead_id = p_lead_id
    AND assigned_at >= _cycle_started_at;

  IF _assignment_count >= 6 THEN
    UPDATE public.leads SET assigned_to = NULL, status = 'novo', updated_at = now() WHERE id = p_lead_id;
    UPDATE public.lead_assignments SET active = false WHERE lead_id = p_lead_id AND active = true;
    INSERT INTO public.audit_events (user_id, lead_id, action, metadata)
    VALUES (NULL, p_lead_id, 'SLA_MAX_REDISTRIBUTIONS', jsonb_build_object(
      'assignment_count', _assignment_count,
      'cycle_started_at', _cycle_started_at,
      'lead_name', _lead.name,
      'message', 'Lead atingiu limite de 5 redistribuições. Aguardando atendimento manual.'
    ));
    RETURN jsonb_build_object('success', false, 'error', 'max_redistributions',
      'message', 'Lead atingiu limite de 5 redistribuições. Aguardando atendimento manual.',
      'assignment_count', _assignment_count);
  END IF;

  IF _lead.property_code IS NOT NULL AND _lead.property_code <> '' THEN
    SELECT transaction_type INTO _prop_tx_type
    FROM public.imoview_properties
    WHERE imoview_code = _lead.property_code AND status = 'active' LIMIT 1;
    IF _prop_tx_type = 'Aluguel' THEN
      RETURN jsonb_build_object('success', false, 'error', 'rental_lead',
        'message', 'Lead de locação não entra na distribuição de vendas.');
    END IF;
  END IF;

  IF _lead.lead_category = 'locacao' THEN
    RETURN jsonb_build_object('success', false, 'error', 'rental_lead',
      'message', 'Lead de locação não entra na distribuição de vendas.');
  END IF;

  SELECT array_agg(DISTINCT la.user_id) INTO _exclude_users
  FROM public.lead_assignments la
  WHERE la.lead_id = p_lead_id
    AND la.assigned_at >= _cycle_started_at;

  IF _lead.assigned_to IS NOT NULL THEN
    SELECT name INTO _previous_name FROM public.profiles WHERE id = _lead.assigned_to;
    UPDATE public.daily_quota
    SET released_count = GREATEST(released_count - 1, 0), updated_at = now()
    WHERE user_id = _lead.assigned_to AND date = CURRENT_DATE;
  END IF;

  UPDATE public.lead_tasks SET status = 'cancelled', updated_at = now()
  WHERE lead_id = p_lead_id AND status = 'pending';

  -- 1) Keyword preferences (unchanged)
  SELECT clp.user_id, clp.keyword INTO _corretor_id, _matched_pref_keyword
  FROM public.corretor_lead_preferences clp
  JOIN public.user_roles ur ON ur.user_id = clp.user_id AND ur.role = 'corretor'
  JOIN public.profiles p ON p.id = clp.user_id
  WHERE clp.active = true
    AND p.department = _target_dept
    AND public.can_receive_lead(clp.user_id) = true
    AND (_exclude_users IS NULL OR clp.user_id <> ALL(_exclude_users))
    AND (
      (clp.match_property_code = true AND _lead.property_code IS NOT NULL
        AND _lead.property_code ILIKE '%' || clp.keyword || '%')
      OR (clp.match_campaign = true AND _lead.campaign IS NOT NULL
        AND _lead.campaign ILIKE '%' || clp.keyword || '%')
      OR (clp.match_campaign = true AND _lead.ad_set IS NOT NULL
        AND _lead.ad_set ILIKE '%' || clp.keyword || '%')
    )
  ORDER BY clp.priority ASC, RANDOM()
  LIMIT 1;

  -- 2) Priority tier — tie-break: today's quota ASC, last-7d received ASC, RANDOM
  IF _corretor_id IS NULL THEN
    SELECT MIN(p.distribution_priority) INTO _min_priority
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.role = 'corretor'
      AND p.department = _target_dept
      AND p.distribution_priority IS NOT NULL
      AND public.can_receive_lead(ur.user_id) = true
      AND (_exclude_users IS NULL OR ur.user_id <> ALL(_exclude_users));

    IF _min_priority IS NOT NULL THEN
      SELECT ur.user_id INTO _corretor_id
      FROM public.user_roles ur
      JOIN public.profiles p ON p.id = ur.user_id
      LEFT JOIN public.daily_quota dq ON dq.user_id = ur.user_id AND dq.date = CURRENT_DATE
      LEFT JOIN LATERAL (
        SELECT COUNT(*) AS c FROM public.lead_assignments la
        WHERE la.user_id = ur.user_id AND la.assigned_at >= (now() - interval '7 days')
      ) l7 ON true
      WHERE ur.role = 'corretor'
        AND p.department = _target_dept
        AND p.distribution_priority = _min_priority
        AND public.can_receive_lead(ur.user_id) = true
        AND (_exclude_users IS NULL OR ur.user_id <> ALL(_exclude_users))
      ORDER BY COALESCE(dq.released_count, 0) ASC, COALESCE(l7.c, 0) ASC, RANDOM()
      LIMIT 1;
    END IF;
  END IF;

  -- 3) Round-robin among department — tie-break: today's quota ASC, last-7d ASC, RANDOM
  IF _corretor_id IS NULL THEN
    SELECT ur.user_id INTO _corretor_id
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    LEFT JOIN public.daily_quota dq ON dq.user_id = ur.user_id AND dq.date = CURRENT_DATE
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS c FROM public.lead_assignments la
      WHERE la.user_id = ur.user_id AND la.assigned_at >= (now() - interval '7 days')
    ) l7 ON true
    WHERE ur.role = 'corretor'
      AND p.department = _target_dept
      AND public.can_receive_lead(ur.user_id) = true
      AND (_exclude_users IS NULL OR ur.user_id <> ALL(_exclude_users))
    ORDER BY COALESCE(dq.released_count, 0) ASC, COALESCE(l7.c, 0) ASC, RANDOM()
    LIMIT 1;
  END IF;

  -- 4) Last-resort: ignore exclude list (except previous owner) — same tie-break
  IF _corretor_id IS NULL THEN
    SELECT ur.user_id INTO _corretor_id
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    LEFT JOIN public.daily_quota dq ON dq.user_id = ur.user_id AND dq.date = CURRENT_DATE
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS c FROM public.lead_assignments la
      WHERE la.user_id = ur.user_id AND la.assigned_at >= (now() - interval '7 days')
    ) l7 ON true
    WHERE ur.role = 'corretor'
      AND p.department = _target_dept
      AND public.can_receive_lead(ur.user_id) = true
      AND (_lead.assigned_to IS NULL OR ur.user_id <> _lead.assigned_to)
    ORDER BY COALESCE(dq.released_count, 0) ASC, COALESCE(l7.c, 0) ASC, RANDOM()
    LIMIT 1;
  END IF;

  -- 5) Absolute last resort
  IF _corretor_id IS NULL THEN
    SELECT ur.user_id INTO _corretor_id
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    LEFT JOIN public.daily_quota dq ON dq.user_id = ur.user_id AND dq.date = CURRENT_DATE
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS c FROM public.lead_assignments la
      WHERE la.user_id = ur.user_id AND la.assigned_at >= (now() - interval '7 days')
    ) l7 ON true
    WHERE ur.role = 'corretor'
      AND p.department = _target_dept
      AND public.can_receive_lead(ur.user_id) = true
    ORDER BY COALESCE(dq.released_count, 0) ASC, COALESCE(l7.c, 0) ASC, RANDOM()
    LIMIT 1;
  END IF;

  IF _corretor_id IS NULL THEN
    UPDATE public.leads SET assigned_to = NULL, status = 'novo', updated_at = now() WHERE id = p_lead_id;
    UPDATE public.lead_assignments SET active = false WHERE lead_id = p_lead_id AND active = true;
    RETURN jsonb_build_object('success', false, 'message', 'Nenhum corretor disponível. Lead retornado ao pool.');
  END IF;

  SELECT name INTO _corretor_name FROM public.profiles WHERE id = _corretor_id;

  UPDATE public.lead_assignments SET active = false WHERE lead_id = p_lead_id AND active = true;

  INSERT INTO public.lead_assignments (lead_id, user_id, active, assigned_at)
  VALUES (p_lead_id, _corretor_id, true, now());

  UPDATE public.leads SET assigned_to = _corretor_id, status = 'novo', updated_at = now()
  WHERE id = p_lead_id;

  _quota := public.get_or_create_daily_quota(_corretor_id, CURRENT_DATE);
  UPDATE public.daily_quota SET released_count = released_count + 1, updated_at = now()
  WHERE user_id = _corretor_id AND date = CURRENT_DATE;

  INSERT INTO public.lead_tasks (lead_id, user_id, task_type, required_day_offset, status)
  VALUES
    (p_lead_id, _corretor_id, 'FIRST_MESSAGE_SENT', 0, 'pending'),
    (p_lead_id, _corretor_id, 'FOLLOWUP_SCHEDULED', 1, 'pending'),
    (p_lead_id, _corretor_id, 'OBJECTION_LOGGED', 1, 'pending'),
    (p_lead_id, _corretor_id, 'FOLLOWUP_DONE', 1, 'pending')
  ON CONFLICT (lead_id, task_type, user_id) WHERE status = 'pending'
  DO NOTHING;

  INSERT INTO public.audit_events (user_id, lead_id, action, metadata)
  VALUES (_corretor_id, p_lead_id, 'LEAD_DISTRIBUTED', jsonb_build_object(
    'from', _previous_name,
    'to', _corretor_name,
    'reason', CASE
      WHEN _matched_pref_keyword IS NOT NULL THEN 'keyword_preference:' || _matched_pref_keyword
      WHEN _min_priority IS NOT NULL THEN 'priority_tier:' || _min_priority
      ELSE 'round_robin_7d_balanced'
    END,
    'preference_keyword', _matched_pref_keyword,
    'priority_tier', _min_priority
  ));

  RETURN jsonb_build_object(
    'success', true,
    'assigned_to', _corretor_id,
    'assigned_name', _corretor_name,
    'previous_owner', _previous_name,
    'preference_matched', _matched_pref_keyword,
    'priority_tier', _min_priority
  );
END;
$function$;