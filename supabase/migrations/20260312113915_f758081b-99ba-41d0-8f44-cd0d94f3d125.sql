
CREATE OR REPLACE FUNCTION public.handle_lead_assignment_tasks()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _has_pending boolean;
  _has_first_msg_done boolean;
BEGIN
  -- Case 1: assigned_to was set or changed
  IF NEW.assigned_to IS NOT NULL AND (OLD.assigned_to IS NULL OR OLD.assigned_to <> NEW.assigned_to) THEN
    
    -- Check if there are existing pending tasks for this lead
    SELECT EXISTS (SELECT 1 FROM public.lead_tasks WHERE lead_id = NEW.id AND status = 'pending')
    INTO _has_pending;

    IF _has_pending THEN
      -- Migrate pending tasks to new user
      UPDATE public.lead_tasks
      SET user_id = NEW.assigned_to, updated_at = now()
      WHERE lead_id = NEW.id AND status = 'pending';
    ELSE
      -- Check if FIRST_MESSAGE_SENT was already completed (avoid duplicating)
      SELECT EXISTS (
        SELECT 1 FROM public.lead_tasks 
        WHERE lead_id = NEW.id AND task_type = 'FIRST_MESSAGE_SENT' AND status = 'done'
      ) INTO _has_first_msg_done;

      IF _has_first_msg_done THEN
        -- First message already done: only create remaining tasks that don't exist as done
        INSERT INTO public.lead_tasks (lead_id, user_id, task_type, required_day_offset, status)
        SELECT t.lead_id, t.user_id, t.task_type, t.required_day_offset, t.status
        FROM (VALUES
          (NEW.id, NEW.assigned_to, 'FOLLOWUP_SCHEDULED',  0, 'pending'),
          (NEW.id, NEW.assigned_to, 'OBJECTION_LOGGED',    1, 'pending'),
          (NEW.id, NEW.assigned_to, 'FOLLOWUP_DONE',       1, 'pending')
        ) AS t(lead_id, user_id, task_type, required_day_offset, status)
        WHERE NOT EXISTS (
          SELECT 1 FROM public.lead_tasks lt
          WHERE lt.lead_id = NEW.id AND lt.task_type = t.task_type AND lt.status IN ('pending', 'done')
        );
      ELSE
        -- No tasks at all: create full default set
        INSERT INTO public.lead_tasks (lead_id, user_id, task_type, required_day_offset, status)
        VALUES
          (NEW.id, NEW.assigned_to, 'FIRST_MESSAGE_SENT',  0, 'pending'),
          (NEW.id, NEW.assigned_to, 'FOLLOWUP_SCHEDULED',  0, 'pending'),
          (NEW.id, NEW.assigned_to, 'OBJECTION_LOGGED',    1, 'pending'),
          (NEW.id, NEW.assigned_to, 'FOLLOWUP_DONE',       1, 'pending');
      END IF;
    END IF;
  END IF;

  -- Case 2: assigned_to was removed (back to pool) → cancel pending tasks
  IF NEW.assigned_to IS NULL AND OLD.assigned_to IS NOT NULL THEN
    UPDATE public.lead_tasks
    SET status = 'cancelled', updated_at = now()
    WHERE lead_id = NEW.id AND status = 'pending';
  END IF;

  RETURN NEW;
END;
$function$;
