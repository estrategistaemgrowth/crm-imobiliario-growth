
-- Drop all existing RESTRICTIVE policies on calendar_events
DROP POLICY IF EXISTS "admin_all_calendar_events" ON public.calendar_events;
DROP POLICY IF EXISTS "corretor_delete_own_calendar_events" ON public.calendar_events;
DROP POLICY IF EXISTS "corretor_insert_own_calendar_events" ON public.calendar_events;
DROP POLICY IF EXISTS "corretor_select_calendar_events" ON public.calendar_events;
DROP POLICY IF EXISTS "corretor_update_own_calendar_events" ON public.calendar_events;
DROP POLICY IF EXISTS "marketing_all_calendar_events" ON public.calendar_events;

-- Recreate as PERMISSIVE policies
CREATE POLICY "admin_all_calendar_events" ON public.calendar_events
  FOR ALL TO public
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "corretor_select_calendar_events" ON public.calendar_events
  FOR SELECT TO public
  USING (has_role(auth.uid(), 'corretor'::app_role));

CREATE POLICY "corretor_insert_own_calendar_events" ON public.calendar_events
  FOR INSERT TO public
  WITH CHECK (has_role(auth.uid(), 'corretor'::app_role) AND created_by = auth.uid());

CREATE POLICY "corretor_update_own_calendar_events" ON public.calendar_events
  FOR UPDATE TO public
  USING (has_role(auth.uid(), 'corretor'::app_role) AND created_by = auth.uid());

CREATE POLICY "corretor_delete_own_calendar_events" ON public.calendar_events
  FOR DELETE TO public
  USING (has_role(auth.uid(), 'corretor'::app_role) AND created_by = auth.uid());

CREATE POLICY "marketing_all_calendar_events" ON public.calendar_events
  FOR ALL TO public
  USING (is_marketing_user(auth.uid()))
  WITH CHECK (is_marketing_user(auth.uid()));
