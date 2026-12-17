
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

    -- FIX: Compare dates only (not timestamps) to avoid same-day cards being marked late
    IF NEW.due_date IS NOT NULL AND CURRENT_DATE <= NEW.due_date::date THEN
      -- Publicado no prazo → bônus
      _bonus_pts := COALESCE((_bonus_rules->>'on_time_publish_bonus')::integer, 30);
      INSERT INTO public.marketing_score_events (user_id, card_id, points, reason)
      VALUES (_assignee, NEW.id, _bonus_pts, 'ON_TIME_PUBLISH');
    ELSIF NEW.due_date IS NOT NULL AND CURRENT_DATE > NEW.due_date::date THEN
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
      'on_time', (NEW.due_date IS NOT NULL AND CURRENT_DATE <= NEW.due_date::date),
      'all_tasks_done', _all_done
    ));
  END IF;
  RETURN NEW;
END;
$$;
