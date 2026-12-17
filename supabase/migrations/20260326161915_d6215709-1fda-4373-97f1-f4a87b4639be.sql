CREATE OR REPLACE FUNCTION public.transfer_lead(
  p_lead_id uuid,
  p_to_user_id uuid,
  p_by_user_id uuid,
  p_to_name text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _lead public.leads;
  _has_first_msg boolean;
  _new_status text;
BEGIN
  SELECT * INTO _lead FROM public.leads WHERE id = p_lead_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'lead_not_found');
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM public.lead_tasks
    WHERE lead_id = p_lead_id
      AND task_type = 'FIRST_MESSAGE_SENT'
      AND status = 'done'
  ) INTO _has_first_msg;

  IF _has_first_msg OR _lead.first_contact_at IS NOT NULL THEN
    _new_status := 'em_atendimento';
  ELSE
    _new_status := COALESCE(_lead.status, 'novo');
  END IF;

  -- ALWAYS set first_contact_at on manual transfer to protect from SLA redistribution
  UPDATE public.leads
  SET assigned_to = p_to_user_id,
      status = _new_status,
      first_contact_at = COALESCE(first_contact_at, now()),
      updated_at = now()
  WHERE id = p_lead_id;

  UPDATE public.lead_assignments
  SET active = false
  WHERE lead_id = p_lead_id AND active = true;

  INSERT INTO public.lead_assignments (lead_id, user_id, active, assigned_at)
  VALUES (p_lead_id, p_to_user_id, true, now());

  -- Cancel old tasks
  UPDATE public.lead_tasks SET status = 'cancelled', updated_at = now()
  WHERE lead_id = p_lead_id AND status = 'pending';

  -- Create fresh tasks for the new agent
  INSERT INTO public.lead_tasks (lead_id, user_id, task_type, required_day_offset, status)
  VALUES
    (p_lead_id, p_to_user_id, 'FIRST_MESSAGE_SENT', 0, 'pending'),
    (p_lead_id, p_to_user_id, 'FOLLOWUP_SCHEDULED', 1, 'pending'),
    (p_lead_id, p_to_user_id, 'OBJECTION_LOGGED', 2, 'pending'),
    (p_lead_id, p_to_user_id, 'FOLLOWUP_DONE', 3, 'pending');

  INSERT INTO public.audit_events (user_id, lead_id, action, metadata)
  VALUES (p_by_user_id, p_lead_id, 'LEAD_TRANSFERRED',
    jsonb_build_object(
      'to_user_id', p_to_user_id,
      'to_name', COALESCE(p_to_name, ''),
      'from_user_id', _lead.assigned_to,
      'lead_name', _lead.name,
      'previous_status', _lead.status,
      'new_status', _new_status,
      'sla_protected', true
    ));

  RETURN jsonb_build_object('success', true, 'lead_id', p_lead_id, 'assigned_to', p_to_user_id);
END;
$function$;