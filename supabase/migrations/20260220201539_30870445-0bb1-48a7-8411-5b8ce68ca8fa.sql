
CREATE OR REPLACE FUNCTION public.calculate_bonus_for_user(_user_id uuid, _date date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _total_active INTEGER;
  _done_active  INTEGER;
  _pending      INTEGER;
  _bonus        INTEGER := 0;
BEGIN
  -- Count non-cancelled tasks for leads assigned today (D0)
  SELECT
    COUNT(*) FILTER (WHERE lt.status IN ('pending', 'done')),
    COUNT(*) FILTER (WHERE lt.status = 'done'),
    COUNT(*) FILTER (WHERE lt.status = 'pending')
  INTO _total_active, _done_active, _pending
  FROM public.lead_tasks lt
  JOIN public.leads l ON l.id = lt.lead_id
  WHERE lt.user_id = _user_id
    AND lt.required_day_offset = 0
    AND DATE(l.created_at) = _date;

  -- Grant bonus if there are NO pending tasks remaining
  -- (all active tasks are done, or all were cancelled)
  IF _pending = 0 AND _total_active > 0 AND _total_active = _done_active THEN
    _bonus := 5;
  -- Also grant bonus if user has zero active tasks at all (all cancelled/redistributed)
  ELSIF _pending = 0 AND _total_active = 0 THEN
    _bonus := 5;
  END IF;

  RETURN _bonus;
END;
$function$;
