
-- Migration 4: Triggers de gamificação marketing

-- Função para calcular nível baseado em marketing_settings
CREATE OR REPLACE FUNCTION public.calculate_marketing_level(p_points integer)
RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _levels jsonb;
  _level integer := 1;
  _entry jsonb;
BEGIN
  SELECT value INTO _levels FROM public.marketing_settings WHERE key = 'marketing_levels';
  IF _levels IS NULL THEN RETURN 1; END IF;
  FOR _entry IN SELECT jsonb_array_elements(_levels) LOOP
    IF p_points >= (_entry->>'min')::integer THEN
      _level := (_entry->>'level')::integer;
    END IF;
  END LOOP;
  RETURN _level;
END;
$$;

-- Trigger: ao concluir marketing_task → gamificação
CREATE OR REPLACE FUNCTION public.on_marketing_task_completed()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _points_map jsonb;
  _points integer;
  _new_total integer;
  _new_level integer;
  _assignee uuid;
BEGIN
  IF NEW.status = 'done' AND (OLD.status IS DISTINCT FROM 'done') THEN
    _assignee := COALESCE(NEW.assignee_id, (SELECT requester_id FROM public.marketing_cards WHERE id = NEW.card_id));
    IF _assignee IS NULL THEN RETURN NEW; END IF;

    -- Buscar pontos do tipo de tarefa
    SELECT value INTO _points_map FROM public.marketing_settings WHERE key = 'marketing_task_points';
    _points := COALESCE((_points_map->>NEW.task_type)::integer, 5);

    -- Marcar completed_at
    NEW.completed_at := now();

    -- Garantir entrada em marketing_scores
    INSERT INTO public.marketing_scores (user_id, total_points, level, streak)
    VALUES (_assignee, 0, 1, 0)
    ON CONFLICT (user_id) DO NOTHING;

    -- Inserir score event
    INSERT INTO public.marketing_score_events (user_id, card_id, task_id, points, reason)
    VALUES (_assignee, NEW.card_id, NEW.id, _points, NEW.task_type);

    -- Recalcular total
    SELECT COALESCE(SUM(points), 0) INTO _new_total
    FROM public.marketing_score_events WHERE user_id = _assignee;

    _new_level := public.calculate_marketing_level(_new_total);

    UPDATE public.marketing_scores
    SET total_points = _new_total, level = _new_level, updated_at = now()
    WHERE user_id = _assignee;

    -- Audit event
    INSERT INTO public.audit_events (user_id, action, metadata)
    VALUES (_assignee, 'MARKETING_TASK_COMPLETED', jsonb_build_object(
      'task_type', NEW.task_type,
      'points', _points,
      'card_id', NEW.card_id,
      'task_id', NEW.id
    ));
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_on_marketing_task_completed
  BEFORE UPDATE ON public.marketing_tasks
  FOR EACH ROW EXECUTE FUNCTION public.on_marketing_task_completed();

-- Trigger: ao publicar card → bônus/penalidade por prazo
CREATE OR REPLACE FUNCTION public.on_marketing_card_published()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _bonus_rules jsonb;
  _penalty_rules jsonb;
  _bonus_pts integer := 0;
  _penalty_pts integer := 0;
  _assignee uuid;
  _new_total integer;
  _new_level integer;
  _all_done boolean;
BEGIN
  IF NEW.status = 'PUBLISHED' AND (OLD.status IS DISTINCT FROM 'PUBLISHED') THEN
    _assignee := NEW.assignee_id;
    IF _assignee IS NULL THEN RETURN NEW; END IF;

    SELECT value INTO _bonus_rules FROM public.marketing_settings WHERE key = 'marketing_bonus_rules';
    SELECT value INTO _penalty_rules FROM public.marketing_settings WHERE key = 'marketing_penalty_rules';

    -- Verificar se todas as tasks estão concluídas
    SELECT NOT EXISTS (
      SELECT 1 FROM public.marketing_tasks WHERE card_id = NEW.id AND status = 'pending'
    ) INTO _all_done;

    -- Garantir entrada em marketing_scores
    INSERT INTO public.marketing_scores (user_id, total_points, level, streak)
    VALUES (_assignee, 0, 1, 0)
    ON CONFLICT (user_id) DO NOTHING;

    IF NEW.due_date IS NOT NULL AND now() <= NEW.due_date THEN
      -- Publicado no prazo → bônus
      _bonus_pts := COALESCE((_bonus_rules->>'on_time_publish_bonus')::integer, 30);
      INSERT INTO public.marketing_score_events (user_id, card_id, points, reason)
      VALUES (_assignee, NEW.id, _bonus_pts, 'ON_TIME_PUBLISH');
    ELSIF NEW.due_date IS NOT NULL AND now() > NEW.due_date THEN
      -- Publicado atrasado → penalidade
      _penalty_pts := COALESCE((_penalty_rules->>'late_penalty_per_day')::integer, -10);
      INSERT INTO public.marketing_score_events (user_id, card_id, points, reason)
      VALUES (_assignee, NEW.id, _penalty_pts, 'LATE_PUBLISH');
    END IF;

    IF _all_done THEN
      -- Todas as tasks concluídas → bônus adicional
      _bonus_pts := _bonus_pts + COALESCE((_bonus_rules->>'all_tasks_done_bonus')::integer, 20);
      INSERT INTO public.marketing_score_events (user_id, card_id, points, reason)
      VALUES (_assignee, NEW.id, COALESCE((_bonus_rules->>'all_tasks_done_bonus')::integer, 20), 'ALL_TASKS_DONE');
    END IF;

    -- Recalcular total
    SELECT COALESCE(SUM(points), 0) INTO _new_total
    FROM public.marketing_score_events WHERE user_id = _assignee;

    _new_level := public.calculate_marketing_level(_new_total);

    UPDATE public.marketing_scores
    SET total_points = _new_total, level = _new_level, updated_at = now()
    WHERE user_id = _assignee;

    -- Audit event
    INSERT INTO public.audit_events (user_id, action, metadata)
    VALUES (_assignee, 'MARKETING_CARD_PUBLISHED', jsonb_build_object(
      'card_id', NEW.id,
      'on_time', (NEW.due_date IS NOT NULL AND now() <= NEW.due_date),
      'all_tasks_done', _all_done
    ));
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_on_marketing_card_published
  BEFORE UPDATE ON public.marketing_cards
  FOR EACH ROW EXECUTE FUNCTION public.on_marketing_card_published();
