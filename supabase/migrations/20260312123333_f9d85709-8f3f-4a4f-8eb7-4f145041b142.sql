-- FIX: Remove duplicate on_task_completed triggers that cause double/triple scoring
-- Currently there are 3 triggers calling on_task_completed():
--   trg_on_task_completed (AFTER UPDATE)
--   trg_on_task_completed_insert (AFTER INSERT)  
--   trg_task_completed (AFTER INSERT OR UPDATE) ← REDUNDANT, causes double fire
-- Dropping the redundant one to prevent double scoring

DROP TRIGGER IF EXISTS trg_task_completed ON public.lead_tasks;

-- Also verify the remaining triggers are correct:
-- trg_on_task_completed: AFTER UPDATE → handles status changes (pending→done)
-- trg_on_task_completed_insert: AFTER INSERT → handles direct inserts with status='done'