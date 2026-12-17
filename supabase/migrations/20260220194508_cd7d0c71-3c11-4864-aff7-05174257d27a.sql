
-- Trigger function: when assigned_to changes on leads, handle tasks
CREATE OR REPLACE FUNCTION public.handle_lead_assignment_tasks()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Case 1: assigned_to was set or changed
  IF NEW.assigned_to IS NOT NULL AND (OLD.assigned_to IS NULL OR OLD.assigned_to <> NEW.assigned_to) THEN
    
    -- Check if there are existing pending tasks for this lead
    IF EXISTS (SELECT 1 FROM public.lead_tasks WHERE lead_id = NEW.id AND status = 'pending') THEN
      -- Migrate pending tasks to new user
      UPDATE public.lead_tasks
      SET user_id = NEW.assigned_to, updated_at = now()
      WHERE lead_id = NEW.id AND status = 'pending';
    ELSE
      -- No pending tasks exist: create default task set
      INSERT INTO public.lead_tasks (lead_id, user_id, task_type, required_day_offset, status)
      VALUES
        (NEW.id, NEW.assigned_to, 'FIRST_MESSAGE_SENT',  0, 'pending'),
        (NEW.id, NEW.assigned_to, 'FOLLOWUP_SCHEDULED',  0, 'pending'),
        (NEW.id, NEW.assigned_to, 'OBJECTION_LOGGED',    1, 'pending'),
        (NEW.id, NEW.assigned_to, 'FOLLOWUP_DONE',       1, 'pending');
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
$$;

-- Create the trigger (AFTER UPDATE so it doesn't conflict with RPCs)
DROP TRIGGER IF EXISTS trg_lead_assignment_tasks ON public.leads;
CREATE TRIGGER trg_lead_assignment_tasks
  AFTER UPDATE OF assigned_to ON public.leads
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_lead_assignment_tasks();

-- Also handle INSERT (when lead is created already assigned)
DROP TRIGGER IF EXISTS trg_lead_insert_tasks ON public.leads;
CREATE TRIGGER trg_lead_insert_tasks
  AFTER INSERT ON public.leads
  FOR EACH ROW
  WHEN (NEW.assigned_to IS NOT NULL)
  EXECUTE FUNCTION public.handle_lead_assignment_tasks();
