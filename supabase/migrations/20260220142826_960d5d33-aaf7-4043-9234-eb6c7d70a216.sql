
-- Allow 'cancelled' status in lead_tasks
ALTER TABLE public.lead_tasks DROP CONSTRAINT IF EXISTS lead_tasks_status_check;
ALTER TABLE public.lead_tasks ADD CONSTRAINT lead_tasks_status_check CHECK (status IN ('pending', 'done', 'cancelled'));
