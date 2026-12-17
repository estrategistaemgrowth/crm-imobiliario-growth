
-- Add recurrence columns to calendar_events
ALTER TABLE public.calendar_events
  ADD COLUMN IF NOT EXISTS recurrence_type text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS recurrence_days integer[] DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS recurrence_interval integer DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS recurrence_end_date date DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS recurrence_group_id uuid DEFAULT NULL;

-- Index for fast group lookups
CREATE INDEX IF NOT EXISTS idx_calendar_events_recurrence_group
  ON public.calendar_events (recurrence_group_id)
  WHERE recurrence_group_id IS NOT NULL;
