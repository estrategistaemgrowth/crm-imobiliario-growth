
-- =============================================
-- PULSE — CORE V2 MIGRATION
-- =============================================

-- 1. AUDIT EVENTS
CREATE TABLE IF NOT EXISTS public.audit_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  lead_id     uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  action      text NOT NULL,
  metadata    jsonb DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view all audit_events"
  ON public.audit_events FOR SELECT
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Corretores can view own audit_events"
  ON public.audit_events FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY "Service role can insert audit_events"
  ON public.audit_events FOR INSERT
  WITH CHECK (true);

-- 2. AGENT SCORES (gamificação persistida)
CREATE TABLE IF NOT EXISTS public.agent_scores (
  user_id       uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  total_points  int NOT NULL DEFAULT 0,
  level         int NOT NULL DEFAULT 1,
  streak        int NOT NULL DEFAULT 0,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.agent_scores ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view all agent_scores"
  ON public.agent_scores FOR ALL
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Corretores can view own agent_scores"
  ON public.agent_scores FOR SELECT
  USING (user_id = auth.uid());

-- 3. SCORE EVENTS (histórico de pontos)
CREATE TABLE IF NOT EXISTS public.score_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lead_id     uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  points      int NOT NULL,
  reason      text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.score_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view all score_events"
  ON public.score_events FOR SELECT
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Corretores can view own score_events"
  ON public.score_events FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY "Service can insert score_events"
  ON public.score_events FOR INSERT
  WITH CHECK (true);

-- 4. INTEGRATION IMOVIEW SETTINGS
CREATE TABLE IF NOT EXISTS public.integration_imoview_settings (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  enabled       boolean NOT NULL DEFAULT false,
  field_mapping jsonb DEFAULT '{}'::jsonb,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.integration_imoview_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage imoview settings"
  ON public.integration_imoview_settings FOR ALL
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- 5. INTEGRATION JOBS (retry queue)
CREATE TABLE IF NOT EXISTS public.integration_jobs (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type           text NOT NULL,
  payload        jsonb DEFAULT '{}'::jsonb,
  status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','done','failed')),
  attempts       int NOT NULL DEFAULT 0,
  last_error     text,
  next_retry_at  timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.integration_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage integration_jobs"
  ON public.integration_jobs FOR ALL
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- 6. TRIGGERS updated_at para novas tabelas
CREATE TRIGGER update_agent_scores_updated_at
  BEFORE UPDATE ON public.agent_scores
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_integration_imoview_settings_updated_at
  BEFORE UPDATE ON public.integration_imoview_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_integration_jobs_updated_at
  BEFORE UPDATE ON public.integration_jobs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 7. PONTUAÇÃO POR TIPO DE TAREFA (constantes em função helper)
CREATE OR REPLACE FUNCTION public.get_task_points(p_task_type text)
RETURNS int
LANGUAGE sql
IMMUTABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE p_task_type
    WHEN 'FIRST_MESSAGE_SENT'   THEN 10
    WHEN 'FOLLOWUP_SCHEDULED'   THEN 8
    WHEN 'OBJECTION_LOGGED'     THEN 15
    WHEN 'VISIT_SCHEDULED'      THEN 20
    WHEN 'FOLLOWUP_DONE'        THEN 12
    ELSE 5
  END;
$$;

-- 8. CALCULAR LEVEL A PARTIR DE PONTOS
CREATE OR REPLACE FUNCTION public.calculate_level(p_points int)
RETURNS int
LANGUAGE sql
IMMUTABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_points >= 10000 THEN 6
    WHEN p_points >= 5000  THEN 5
    WHEN p_points >= 2000  THEN 4
    WHEN p_points >= 800   THEN 3
    WHEN p_points >= 250   THEN 2
    ELSE 1
  END;
$$;

-- 9. RPC ATÔMICA: release_next_lead
-- Atribui o próximo lead disponível ao corretor de forma transacional
-- Usa FOR UPDATE SKIP LOCKED para evitar race conditions
CREATE OR REPLACE FUNCTION public.release_next_lead(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _quota        public.daily_quota;
  _lead         public.leads;
  _total_limit  int;
  _pending_tasks jsonb;
BEGIN
  -- 1. Obter ou criar quota do dia
  _quota := public.get_or_create_daily_quota(p_user_id, CURRENT_DATE);
  _total_limit := _quota.base_limit + _quota.bonus_limit;

  -- 2. Verificar limite da cota
  IF _quota.released_count >= _total_limit THEN
    -- Buscar tarefas pendentes para retornar como motivo
    SELECT jsonb_agg(jsonb_build_object(
      'id', lt.id,
      'task_type', lt.task_type,
      'lead_id', lt.lead_id,
      'required_day_offset', lt.required_day_offset
    ))
    INTO _pending_tasks
    FROM public.lead_tasks lt
    WHERE lt.user_id = p_user_id
      AND lt.status = 'pending';

    RETURN jsonb_build_object(
      'success', false,
      'error', 'quota_reached',
      'message', 'Cota diária atingida. Complete as tarefas pendentes para liberar mais leads.',
      'quota', row_to_json(_quota),
      'pending_tasks', COALESCE(_pending_tasks, '[]'::jsonb)
    );
  END IF;

  -- 3. Buscar 1 lead disponível no pool com lock (evita race condition)
  SELECT l.* INTO _lead
  FROM public.leads l
  WHERE l.assigned_to IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.lead_assignments la
      WHERE la.lead_id = l.id AND la.active = true
    )
  ORDER BY l.created_at ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  -- 4. Nenhum lead disponível no pool
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'no_leads_available',
      'message', 'Não há leads disponíveis no pool no momento. Aguarde novos leads chegarem.',
      'quota', row_to_json(_quota)
    );
  END IF;

  -- 5. Atribuir lead ao corretor
  UPDATE public.leads
  SET assigned_to = p_user_id,
      updated_at  = now()
  WHERE id = _lead.id;

  -- 6. Fechar atribuição anterior (se houver) e criar nova
  UPDATE public.lead_assignments
  SET active = false
  WHERE lead_id = _lead.id AND active = true;

  INSERT INTO public.lead_assignments (lead_id, user_id, active, assigned_at)
  VALUES (_lead.id, p_user_id, true, now());

  -- 7. Incrementar released_count na cota
  UPDATE public.daily_quota
  SET released_count = released_count + 1,
      updated_at     = now()
  WHERE user_id = p_user_id AND date = CURRENT_DATE
  RETURNING * INTO _quota;

  -- 8. Criar tarefas D0 para o lead
  INSERT INTO public.lead_tasks (lead_id, user_id, task_type, required_day_offset, status)
  VALUES
    (_lead.id, p_user_id, 'FIRST_MESSAGE_SENT',  0, 'pending'),
    (_lead.id, p_user_id, 'FOLLOWUP_SCHEDULED',  0, 'pending');

  -- 9. Criar tarefas D+1 para o lead
  INSERT INTO public.lead_tasks (lead_id, user_id, task_type, required_day_offset, status)
  VALUES
    (_lead.id, p_user_id, 'OBJECTION_LOGGED', 1, 'pending'),
    (_lead.id, p_user_id, 'FOLLOWUP_DONE',    1, 'pending');

  -- 10. Registrar evento de auditoria
  INSERT INTO public.audit_events (user_id, lead_id, action, metadata)
  VALUES (
    p_user_id,
    _lead.id,
    'LEAD_ASSIGNED',
    jsonb_build_object(
      'released_count', _quota.released_count,
      'total_limit', _total_limit,
      'lead_name', _lead.name,
      'lead_source', _lead.source
    )
  );

  -- 11. Garantir que o corretor tem entrada em agent_scores
  INSERT INTO public.agent_scores (user_id, total_points, level, streak)
  VALUES (p_user_id, 0, 1, 0)
  ON CONFLICT (user_id) DO NOTHING;

  -- 12. Retornar lead atribuído + quota atualizada
  RETURN jsonb_build_object(
    'success', true,
    'lead', row_to_json(_lead),
    'quota', row_to_json(_quota),
    'pending_tasks', '[]'::jsonb
  );
END;
$$;

-- 10. TRIGGER on_task_completed — ATUALIZADO com gamificação
CREATE OR REPLACE FUNCTION public.on_task_completed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _bonus        int;
  _total_all    int;
  _done_all     int;
  _pct          numeric;
  _task_points  int;
  _new_total    int;
  _new_level    int;
BEGIN
  IF NEW.status = 'done' AND (OLD.status IS NULL OR OLD.status <> 'done') THEN

    -- Pontos por tipo de tarefa
    _task_points := public.get_task_points(NEW.task_type);

    -- Garantir que o corretor tem entrada em agent_scores
    INSERT INTO public.agent_scores (user_id, total_points, level, streak)
    VALUES (NEW.user_id, 0, 1, 0)
    ON CONFLICT (user_id) DO NOTHING;

    -- Registrar score_event
    INSERT INTO public.score_events (user_id, lead_id, points, reason)
    VALUES (NEW.user_id, NEW.lead_id, _task_points, NEW.task_type);

    -- Recalcular total de pontos
    SELECT COALESCE(SUM(se.points), 0)
    INTO _new_total
    FROM public.score_events se
    WHERE se.user_id = NEW.user_id;

    _new_level := public.calculate_level(_new_total);

    -- Atualizar agent_scores
    UPDATE public.agent_scores
    SET total_points = _new_total,
        level        = _new_level,
        updated_at   = now()
    WHERE user_id = NEW.user_id;

    -- Registrar em audit_events
    INSERT INTO public.audit_events (user_id, lead_id, action, metadata)
    VALUES (
      NEW.user_id,
      NEW.lead_id,
      'TASK_COMPLETED',
      jsonb_build_object(
        'task_type', NEW.task_type,
        'points_earned', _task_points,
        'total_points', _new_total
      )
    );

    -- Recalcular bônus D0
    _bonus := public.calculate_bonus_for_user(NEW.user_id, CURRENT_DATE);

    -- Verificar % de tarefas concluídas
    SELECT COUNT(*), COUNT(*) FILTER (WHERE lt.status = 'done')
    INTO _total_all, _done_all
    FROM public.lead_tasks lt
    WHERE lt.user_id = NEW.user_id;

    IF _total_all > 0 THEN
      _pct := (_done_all::numeric / _total_all::numeric) * 100;
    ELSE
      _pct := 100;
    END IF;

    -- Atualizar quota do dia
    UPDATE public.daily_quota
    SET bonus_limit    = _bonus,
        penalty_applied = CASE WHEN _pct >= 50 THEN false ELSE penalty_applied END,
        base_limit      = CASE WHEN _pct >= 50 AND penalty_applied = true THEN 10 ELSE base_limit END,
        updated_at      = now()
    WHERE user_id = NEW.user_id AND date = CURRENT_DATE;

  END IF;
  RETURN NEW;
END;
$$;

-- Recriar o trigger (DROP IF EXISTS para evitar duplicata)
DROP TRIGGER IF EXISTS trg_on_task_completed ON public.lead_tasks;
CREATE TRIGGER trg_on_task_completed
  AFTER UPDATE ON public.lead_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.on_task_completed();

-- Trigger também para INSERT (caso task seja criada já como done)
DROP TRIGGER IF EXISTS trg_on_task_completed_insert ON public.lead_tasks;
CREATE TRIGGER trg_on_task_completed_insert
  AFTER INSERT ON public.lead_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.on_task_completed();

-- Índices para performance
CREATE INDEX IF NOT EXISTS idx_audit_events_lead_id   ON public.audit_events(lead_id);
CREATE INDEX IF NOT EXISTS idx_audit_events_user_id   ON public.audit_events(user_id);
CREATE INDEX IF NOT EXISTS idx_score_events_user_id   ON public.score_events(user_id);
CREATE INDEX IF NOT EXISTS idx_leads_assigned_to      ON public.leads(assigned_to);
CREATE INDEX IF NOT EXISTS idx_leads_pool             ON public.leads(assigned_to) WHERE assigned_to IS NULL;
CREATE INDEX IF NOT EXISTS idx_lead_tasks_user_status ON public.lead_tasks(user_id, status);
