
-- Allow corretores to manage their own calendar events
CREATE POLICY "corretor_insert_own_calendar_events"
ON public.calendar_events
FOR INSERT
WITH CHECK (
  has_role(auth.uid(), 'corretor'::app_role) AND created_by = auth.uid()
);

CREATE POLICY "corretor_update_own_calendar_events"
ON public.calendar_events
FOR UPDATE
USING (
  has_role(auth.uid(), 'corretor'::app_role) AND created_by = auth.uid()
);

CREATE POLICY "corretor_delete_own_calendar_events"
ON public.calendar_events
FOR DELETE
USING (
  has_role(auth.uid(), 'corretor'::app_role) AND created_by = auth.uid()
);
