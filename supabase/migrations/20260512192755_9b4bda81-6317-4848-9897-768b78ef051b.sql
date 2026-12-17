
ALTER TABLE public.integration_imoview_settings
  ADD COLUMN IF NOT EXISTS lookup_before_distribution_enabled boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.assign_lead_to_imoview_agent(
  p_lead_id uuid,
  p_user_id uuid,
  p_imoview_codigocliente text DEFAULT NULL,
  p_imoview_corretor_nome text DEFAULT NULL,
  p_imoview_corretor_codigo text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _lead public.leads;
  _can_receive boolean;
  _user_name text;
  _existing_tags text[];
BEGIN
  SELECT * INTO _lead FROM public.leads WHERE id = p_lead_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'lead_not_found');
  END IF;

  -- Verifica se o usuário-alvo é corretor ativo que recebe leads
  SELECT (p.receives_leads AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = p_user_id AND ur.role = 'corretor'
  )), p.name
  INTO _can_receive, _user_name
  FROM public.profiles p WHERE p.id = p_user_id;

  IF _can_receive IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('success', false, 'error', 'agent_not_eligible');
  END IF;

  -- Cancela tasks pendentes
  UPDATE public.lead_tasks
    SET status = 'cancelled', updated_at = now()
    WHERE lead_id = p_lead_id AND status = 'pending';

  -- Marca atribuições antigas como inativas
  UPDATE public.lead_assignments
    SET active = false
    WHERE lead_id = p_lead_id AND active = true;

  -- Cria nova atribuição
  INSERT INTO public.lead_assignments (lead_id, user_id, active, assigned_at)
  VALUES (p_lead_id, p_user_id, true, now());

  -- Adiciona tag imoview_recidiva
  _existing_tags := COALESCE(_lead.lead_tags, '{}'::text[]);
  IF NOT ('imoview_recidiva' = ANY(_existing_tags)) THEN
    _existing_tags := array_append(_existing_tags, 'imoview_recidiva');
  END IF;

  -- Atualiza lead: assigned_to + status em_atendimento + first_contact_at protege de SLA
  UPDATE public.leads
  SET assigned_to = p_user_id,
      status = 'em_atendimento',
      first_contact_at = COALESCE(first_contact_at, now()),
      lead_tags = _existing_tags,
      updated_at = now()
  WHERE id = p_lead_id;

  -- Cria 4 tasks padrão (pulando se já existirem)
  INSERT INTO public.lead_tasks (lead_id, user_id, task_type, required_day_offset, status)
  VALUES
    (p_lead_id, p_user_id, 'FIRST_MESSAGE_SENT', 0, 'pending'),
    (p_lead_id, p_user_id, 'FOLLOWUP_SCHEDULED', 1, 'pending'),
    (p_lead_id, p_user_id, 'OBJECTION_LOGGED', 2, 'pending'),
    (p_lead_id, p_user_id, 'FOLLOWUP_DONE', 3, 'pending')
  ON CONFLICT DO NOTHING;

  -- Mapeia lead → cliente Imoview se ainda não mapeado
  IF p_imoview_codigocliente IS NOT NULL AND p_imoview_codigocliente <> '' THEN
    INSERT INTO public.imoview_sync_map (entity_type, local_id, imoview_id, metadata)
    VALUES ('lead', p_lead_id, p_imoview_codigocliente, jsonb_build_object(
      'source', 'pre_distribution_lookup',
      'corretor_codigo', p_imoview_corretor_codigo,
      'corretor_nome', p_imoview_corretor_nome
    ))
    ON CONFLICT DO NOTHING;
  END IF;

  -- Audit
  INSERT INTO public.audit_events (user_id, lead_id, action, metadata)
  VALUES (p_user_id, p_lead_id, 'LEAD_IMOVIEW_MATCH', jsonb_build_object(
    'codigocliente', p_imoview_codigocliente,
    'corretor_codigo', p_imoview_corretor_codigo,
    'corretor_nome', p_imoview_corretor_nome,
    'assigned_to_name', _user_name,
    'source', 'imoview_pre_distribution',
    'previous_status', _lead.status,
    'sla_protected', true
  ));

  RETURN jsonb_build_object(
    'success', true,
    'assigned_to', p_user_id,
    'assigned_name', _user_name
  );
END;
$$;
