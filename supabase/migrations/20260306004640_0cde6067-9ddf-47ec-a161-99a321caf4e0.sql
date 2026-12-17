
-- Add lead_category column to leads table
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS lead_category text DEFAULT NULL;

-- Create function to rollback quota when lead is marked as locacao or captacao
CREATE OR REPLACE FUNCTION public.rollback_quota_for_category(_user_id uuid, _lead_id uuid, _category text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- Update lead category
  UPDATE public.leads SET lead_category = _category, updated_at = now() WHERE id = _lead_id;

  -- Decrement released_count for today's quota
  UPDATE public.daily_quota
  SET released_count = GREATEST(released_count - 1, 0), updated_at = now()
  WHERE user_id = _user_id AND date = CURRENT_DATE;

  -- Record audit event
  INSERT INTO public.audit_events (user_id, lead_id, action, metadata)
  VALUES (_user_id, _lead_id, 'LEAD_MARKED_' || UPPER(_category),
    jsonb_build_object('category', _category));
END;
$$;
