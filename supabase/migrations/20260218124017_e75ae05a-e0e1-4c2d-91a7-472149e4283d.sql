
-- Atualiza apply_d1_penalty: penalidade fixa de 5 leads/dia se < 50% das tarefas do dia anterior concluídas
CREATE OR REPLACE FUNCTION public.apply_d1_penalty(_user_id uuid, _date date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _total_d1 INTEGER;
  _done_d1  INTEGER;
  _pct      NUMERIC;
BEGIN
  -- Conta tarefas do dia anterior (D0 e D+1 criadas ontem)
  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE lt.status = 'done')
  INTO _total_d1, _done_d1
  FROM public.lead_tasks lt
  JOIN public.leads l ON l.id = lt.lead_id
  WHERE lt.user_id = _user_id
    AND DATE(l.created_at) = _date - INTERVAL '1 day';

  -- Calcula percentual de conclusão
  IF _total_d1 > 0 THEN
    _pct := (_done_d1::NUMERIC / _total_d1::NUMERIC) * 100;
  ELSE
    _pct := 100; -- sem tarefas = sem penalidade
  END IF;

  -- Se completou menos de 50% → penalidade: base_limit = 5
  IF _pct < 50 THEN
    UPDATE public.daily_quota
    SET penalty_applied = true,
        base_limit = 5,
        updated_at = now()
    WHERE user_id = _user_id AND date = _date;
  ELSE
    -- Completou 50%+ → sem penalidade, garante base_limit = 10
    UPDATE public.daily_quota
    SET penalty_applied = false,
        base_limit = 10,
        updated_at = now()
    WHERE user_id = _user_id AND date = _date;
  END IF;
END;
$function$;

-- Atualiza on_task_completed: ao completar tarefa, reavalia penalidade do dia atual
-- Se o corretor colocou as tarefas em dia (>= 50%), remove a penalidade e volta para 10
CREATE OR REPLACE FUNCTION public.on_task_completed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _bonus      INTEGER;
  _total_all  INTEGER;
  _done_all   INTEGER;
  _pct        NUMERIC;
BEGIN
  IF NEW.status = 'done' AND (OLD.status IS NULL OR OLD.status <> 'done') THEN

    -- Recalcula bônus D0
    _bonus := public.calculate_bonus_for_user(NEW.user_id, CURRENT_DATE);

    -- Verifica se o corretor está em dia (>= 50% de todas as tarefas pendentes)
    SELECT
      COUNT(*),
      COUNT(*) FILTER (WHERE lt.status = 'done')
    INTO _total_all, _done_all
    FROM public.lead_tasks lt
    WHERE lt.user_id = NEW.user_id;

    IF _total_all > 0 THEN
      _pct := (_done_all::NUMERIC / _total_all::NUMERIC) * 100;
    ELSE
      _pct := 100;
    END IF;

    -- Atualiza quota: bônus + avalia se remove penalidade
    UPDATE public.daily_quota
    SET bonus_limit = _bonus,
        -- Se em dia (>= 50%), remove penalidade e volta base para 10
        penalty_applied = CASE WHEN _pct >= 50 THEN false ELSE penalty_applied END,
        base_limit = CASE WHEN _pct >= 50 AND penalty_applied = true THEN 10 ELSE base_limit END,
        updated_at = now()
    WHERE user_id = NEW.user_id AND date = CURRENT_DATE;

  END IF;
  RETURN NEW;
END;
$function$;
