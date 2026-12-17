
-- 1. Allow corretores to see other corretor roles (needed for gamification ranking)
CREATE POLICY "Corretores can view corretor roles"
ON public.user_roles
FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'corretor'::app_role) 
  AND role = 'corretor'::app_role
);

-- 2. Update on_task_completed trigger to set first_contact_at and em_atendimento on FIRST_MESSAGE_SENT
CREATE OR REPLACE FUNCTION public.on_task_completed()
RETURNS TRIGGER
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
  _lead_status  text;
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

    -- ★ AUTO-TRANSITION: When FIRST_MESSAGE_SENT is completed, move lead to em_atendimento
    IF NEW.task_type = 'FIRST_MESSAGE_SENT' AND NEW.lead_id IS NOT NULL THEN
      SELECT status INTO _lead_status FROM public.leads WHERE id = NEW.lead_id;
      IF _lead_status = 'novo' THEN
        UPDATE public.leads
        SET status = 'em_atendimento',
            first_contact_at = now(),
            updated_at = now()
        WHERE id = NEW.lead_id
          AND status = 'novo';

        INSERT INTO public.audit_events (user_id, lead_id, action, metadata)
        VALUES (
          NEW.user_id,
          NEW.lead_id,
          'STATUS_CHANGED',
          jsonb_build_object('from', 'novo', 'to', 'em_atendimento', 'reason', 'auto_first_message_sent')
        );
      END IF;
    END IF;

    _bonus := public.calculate_bonus_for_user(NEW.user_id, CURRENT_DATE);

    UPDATE public.daily_quota
    SET bonus_limit = _bonus,
        updated_at  = now()
    WHERE user_id = NEW.user_id AND date = CURRENT_DATE;

  END IF;
  RETURN NEW;
END;
$$;
