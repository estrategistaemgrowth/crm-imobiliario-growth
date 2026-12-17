
-- ================================================================
-- Tabela de presença dos corretores
-- ================================================================
CREATE TABLE public.corretor_presence (
  user_id   UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  status    TEXT NOT NULL DEFAULT 'offline'
              CHECK (status IN ('online', 'busy', 'offline')),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.corretor_presence ENABLE ROW LEVEL SECURITY;

-- Corretores veem e atualizam a própria presença
CREATE POLICY "Users can view own presence"
  ON public.corretor_presence FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can upsert own presence"
  ON public.corretor_presence FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own presence"
  ON public.corretor_presence FOR UPDATE
  USING (auth.uid() = user_id);

-- Admins veem tudo
CREATE POLICY "Admins can view all presence"
  ON public.corretor_presence FOR SELECT
  USING (has_role(auth.uid(), 'admin'::app_role));

-- Trigger para updated_at
CREATE TRIGGER update_corretor_presence_updated_at
  BEFORE UPDATE ON public.corretor_presence
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- ================================================================
-- RPC: auto_distribute_lead
-- Distribui um lead específico para um corretor online e elegível (aleatório)
-- ================================================================
CREATE OR REPLACE FUNCTION public.auto_distribute_lead(p_lead_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _lead          public.leads;
  _corretor_id   uuid;
  _quota         public.daily_quota;
  _total_limit   int;
BEGIN
  -- 1. Buscar o lead e garantir que ainda está no pool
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

  -- 2. Escolher aleatoriamente um corretor online que ainda pode receber leads
  SELECT cp.user_id INTO _corretor_id
  FROM public.corretor_presence cp
  JOIN public.user_roles ur ON ur.user_id = cp.user_id AND ur.role = 'corretor'
  WHERE cp.status = 'online'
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

  -- 3. Obter/criar cota do dia
  _quota := public.get_or_create_daily_quota(_corretor_id, CURRENT_DATE);
  _total_limit := _quota.base_limit + _quota.bonus_limit;

  -- 4. Atribuir lead ao corretor
  UPDATE public.leads
  SET assigned_to = _corretor_id,
      updated_at  = now()
  WHERE id = p_lead_id;

  -- 5. Registrar atribuição
  UPDATE public.lead_assignments
  SET active = false
  WHERE lead_id = p_lead_id AND active = true;

  INSERT INTO public.lead_assignments (lead_id, user_id, active, assigned_at)
  VALUES (p_lead_id, _corretor_id, true, now());

  -- 6. Incrementar cota
  UPDATE public.daily_quota
  SET released_count = released_count + 1,
      updated_at     = now()
  WHERE user_id = _corretor_id AND date = CURRENT_DATE
  RETURNING * INTO _quota;

  -- 7. Criar tarefas D0 e D+1
  INSERT INTO public.lead_tasks (lead_id, user_id, task_type, required_day_offset, status)
  VALUES
    (p_lead_id, _corretor_id, 'FIRST_MESSAGE_SENT',  0, 'pending'),
    (p_lead_id, _corretor_id, 'FOLLOWUP_SCHEDULED',  0, 'pending'),
    (p_lead_id, _corretor_id, 'OBJECTION_LOGGED',    1, 'pending'),
    (p_lead_id, _corretor_id, 'FOLLOWUP_DONE',       1, 'pending');

  -- 8. Garantir entrada em agent_scores
  INSERT INTO public.agent_scores (user_id, total_points, level, streak)
  VALUES (_corretor_id, 0, 1, 0)
  ON CONFLICT (user_id) DO NOTHING;

  -- 9. Evento de auditoria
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
