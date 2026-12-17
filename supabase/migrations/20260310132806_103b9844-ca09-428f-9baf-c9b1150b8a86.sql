
-- Drop the OLD overload (without p_assignee_id) so PostgreSQL stops being ambiguous
DROP FUNCTION IF EXISTS public.create_marketing_request_with_tasks(text, text, text, text, text, timestamptz, text[], text, uuid, jsonb);
