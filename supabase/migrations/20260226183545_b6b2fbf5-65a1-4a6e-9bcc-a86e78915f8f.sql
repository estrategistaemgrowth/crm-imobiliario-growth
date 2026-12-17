
-- Add status column to calendar_events
ALTER TABLE public.calendar_events
ADD COLUMN status text NOT NULL DEFAULT 'pending';

-- Add comment for clarity
COMMENT ON COLUMN public.calendar_events.status IS 'pending, done, postponed';
