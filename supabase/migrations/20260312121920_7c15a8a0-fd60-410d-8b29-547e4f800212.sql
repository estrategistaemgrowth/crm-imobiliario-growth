CREATE OR REPLACE FUNCTION public.on_task_completed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

    _task_points := public.get_task_points(NEW.task_type);

    INSERT INTO public.agent_scores (user_id, total_points, level, streak)
    VALUES (NEW.user_id, 0, 1, 0)
    ON CONFLICT (user_id) DO NOTHING;

    INSERT INTO public.score_events (user_id, lead_id, points, reason)
    VALUES (NEW.user_id, NEW.lead_id, _task_points, NEW.task_type);

    SELECT COALESCE(SUM(se.points), 0)
    INTO _new_total
    FROM public.score_events se
    WHERE se.user_id = NEW.user_id;

    _new_level := public.calculate_level(_new_total);

    UPDATE public.agent_scores
    SET total_points = _new_total,
        level        = _new_level,
        updated_at   = now()
    WHERE user_id = NEW.user_id;

    -- Include task payload in audit for full timeline context
    INSERT INTO public.audit_events (user_id, lead_id, action, metadata)
    VALUES (
      NEW.user_id,
      NEW.lead_id,
      'TASK_COMPLETED',
      jsonb_build_object(
        'task_type', NEW.task_type,
        'points_earned', _task_points,
        'total_points', _new_total,
        'payload', COALESCE(NEW.payload, '{}'::jsonb)
      )
    );

    _bonus := public.calculate_bonus_for_user(NEW.user_id, CURRENT_DATE);

    SELECT COUNT(*), COUNT(*) FILTER (WHERE lt.status = 'done')
    INTO _total_all, _done_all
    FROM public.lead_tasks lt
    WHERE lt.user_id = NEW.user_id;

    IF _total_all > 0 THEN
      _pct := (_done_all::numeric / _total_all::numeric) * 100;
    ELSE
      _pct := 100;
    END IF;

    UPDATE public.daily_quota
    SET bonus_limit    = _bonus,
        penalty_applied = CASE WHEN _pct >= 50 THEN false ELSE penalty_applied END,
        base_limit      = CASE WHEN _pct >= 50 AND penalty_applied = true THEN 10 ELSE base_limit END,
        updated_at      = now()
    WHERE user_id = NEW.user_id AND date = CURRENT_DATE;

  END IF;
  RETURN NEW;
END;
$function$;