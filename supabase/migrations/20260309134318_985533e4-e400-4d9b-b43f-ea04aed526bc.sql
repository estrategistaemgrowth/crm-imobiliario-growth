
-- Drop all existing RESTRICTIVE policies on lead_tasks
DROP POLICY IF EXISTS "Admins can view all tasks" ON public.lead_tasks;
DROP POLICY IF EXISTS "Corretores can insert own tasks" ON public.lead_tasks;
DROP POLICY IF EXISTS "Corretores can update own tasks" ON public.lead_tasks;
DROP POLICY IF EXISTS "Corretores can view own tasks" ON public.lead_tasks;
DROP POLICY IF EXISTS "admin_delete_lead_tasks" ON public.lead_tasks;

-- Recreate as PERMISSIVE (default) so any ONE passing grants access
CREATE POLICY "Admins can manage all tasks"
  ON public.lead_tasks FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Corretores can view own tasks"
  ON public.lead_tasks FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Corretores can insert own tasks"
  ON public.lead_tasks FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Corretores can update own tasks"
  ON public.lead_tasks FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
