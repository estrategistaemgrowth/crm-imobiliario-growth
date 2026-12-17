
-- Create calendar_events table for marketing custom events
CREATE TABLE public.calendar_events (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  title TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT 'OTHER',
  description TEXT,
  event_date DATE NOT NULL,
  event_time TIME,
  end_time TIME,
  location TEXT,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assignee_id UUID REFERENCES public.profiles(id),
  color TEXT DEFAULT 'blue',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

-- Admin sees all
CREATE POLICY "admin_all_calendar_events"
  ON public.calendar_events FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role));

-- Marketing users see all
CREATE POLICY "marketing_all_calendar_events"
  ON public.calendar_events FOR ALL
  USING (is_marketing_user(auth.uid()));

-- Corretors can see events (read-only)
CREATE POLICY "corretor_select_calendar_events"
  ON public.calendar_events FOR SELECT
  USING (has_role(auth.uid(), 'corretor'::app_role));

-- Trigger for updated_at
CREATE TRIGGER update_calendar_events_updated_at
  BEFORE UPDATE ON public.calendar_events
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Enable realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.calendar_events;
