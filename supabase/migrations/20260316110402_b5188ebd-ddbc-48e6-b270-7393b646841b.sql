ALTER TABLE public.lead_tasks DROP CONSTRAINT lead_tasks_task_type_check;

ALTER TABLE public.lead_tasks ADD CONSTRAINT lead_tasks_task_type_check
  CHECK (task_type = ANY (ARRAY[
    'FIRST_MESSAGE_SENT'::text,
    'FOLLOWUP_SCHEDULED'::text,
    'VISIT_SCHEDULED'::text,
    'OBJECTION_LOGGED'::text,
    'FOLLOWUP_DONE'::text,
    'PROPOSAL_SENT'::text
  ]));