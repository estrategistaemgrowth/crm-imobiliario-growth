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
  _distributed  int := 0;
  _failed       int := 0;
  _skipped_rental int := 0;
  _skipped_contacted int := 0;
  _skipped_no_phone int := 0;
  _skipped_max_redist int := 0;
  _prop_tx_type text;
  _has_first_msg boolean;
  _assignment_count int;
BEGIN
  FOR _lead IN
    SELECT l.* FROM public.leads l
    WHERE l.assigned_to IS NULL AND l.status = 'novo'
      AND l.first_contact_at IS NULL
      AND l.lead_category IS DISTINCT FROM 'locacao'
      AND NOT EXISTS (SELECT 1 FROM public.lead_assignments la WHERE la.lead_id = l.id AND la.active = true)
    ORDER BY l.created_at ASC LIMIT 20 FOR UPDATE SKIP LOCKED
  LOOP
    -- Guard: skip leads without valid phone (LID or NULL)
    IF _lead.phone IS NULL OR _lead.phone = '' OR _lead.phone ~ '\d+@lid' THEN
      _skipped_no_phone := _skipped_no_phone + 1;
      CONTINUE;
    END IF;

    -- ★ Guard: skip leads that hit max redistribution limit (6+ assignments)
    SELECT COUNT(*) INTO _assignment_count
    FROM public.lead_assignments WHERE lead_id = _lead.id;

    IF _assignment_count >= 6 THEN
      _skipped_max_redist := _skipped_max_redist + 1;
      CONTINUE;
    END IF;

    -- Guard: check if lead has FIRST_MESSAGE_SENT done
    SELECT EXISTS(
      SELECT 1 FROM public.lead_tasks
      WHERE lead_id = _lead.id AND task_type = 'FIRST_MESSAGE_SENT' AND status = 'done'
    ) INTO _has_first_msg;

    IF _has_first_msg THEN
      UPDATE public.leads SET first_contact_at = now(), status = 'em_atendimento', updated_at = now()
      WHERE id = _lead.id;
      _skipped_contacted := _skipped_contacted + 1;
      CONTINUE;
    END IF;

    -- Check if property is rental → skip
    _prop_tx_type := NULL;
    IF _lead.property_code IS NOT NULL AND _lead.property_code <> '' THEN
      SELECT transaction_type INTO _prop_tx_type
      FROM public.imoview_properties
      WHERE imoview_code = _lead.property_code AND status = 'active'
      LIMIT 1;

      IF _prop_tx_type = 'Aluguel' THEN
        _skipped_rental := _skipped_rental + 1;
        CONTINUE;
      END IF;
    END IF;

    -- ROUND-ROBIN: pick corretor with fewest leads today (least-loaded)
    SELECT ur.user_id INTO _corretor_id
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    LEFT JOIN public.daily_quota dq ON dq.user_id = ur.user_id AND dq.date = CURRENT_DATE
    WHERE ur.role = 'corretor'
      AND p.department = 'vendas'
      AND public.can_receive_lead(ur.user_id) = true
    ORDER BY COALESCE(dq.released_count, 0) ASC, RANDOM()
    LIMIT 1;

    IF _corretor_id IS NULL THEN
      _failed := _failed + 1;
      CONTINUE;
    END IF;

    -- Assign lead
    UPDATE public.leads SET assigned_to = _corretor_id, status = 'novo', updated_at = now()
    WHERE id = _lead.id;

    INSERT INTO public.lead_assignments (lead_id, user_id, active, assigned_at)
    VALUES (_lead.id, _corretor_id, true, now());

    _quota := public.get_or_create_daily_quota(_corretor_id, CURRENT_DATE);
    UPDATE public.daily_quota SET released_count = released_count + 1, updated_at = now()
    WHERE user_id = _corretor_id AND date = CURRENT_DATE;

    INSERT INTO public.agent_scores (user_id, total_points, level, streak)
    VALUES (_corretor_id, 0, 1, 0)
    ON CONFLICT (user_id) DO NOTHING;

    INSERT INTO public.lead_tasks (lead_id, user_id, task_type, required_day_offset, status)
    VALUES
      (_lead.id, _corretor_id, 'FIRST_MESSAGE_SENT', 0, 'pending'),
      (_lead.id, _corretor_id, 'FOLLOWUP_SCHEDULED', 0, 'pending'),
      (_lead.id, _corretor_id, 'OBJECTION_LOGGED', 1, 'pending'),
      (_lead.id, _corretor_id, 'FOLLOWUP_DONE', 1, 'pending')
    ON CONFLICT (lead_id, task_type, user_id) WHERE status = 'pending'
    DO NOTHING;

    INSERT INTO public.audit_events (user_id, lead_id, action, metadata)
    VALUES (_corretor_id, _lead.id, 'LEAD_POOL_DISTRIBUTED',
      jsonb_build_object(
        'lead_name', _lead.name,
        'lead_source', _lead.source,
        'distribution_mode', 'round_robin',
        'target_department', 'vendas'
      ));

    _distributed := _distributed + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'distributed', _distributed,
    'failed', _failed,
    'skipped_rental', _skipped_rental,
    'skipped_contacted', _skipped_contacted,
    'skipped_no_phone', _skipped_no_phone,
    'skipped_max_redist', _skipped_max_redist
  );
END;
$function$;