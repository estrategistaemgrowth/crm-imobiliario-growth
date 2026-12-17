-- Allow corretors to see marketing tasks assigned to them
CREATE POLICY "corretor_select_assigned_marketing_tasks" ON public.marketing_tasks
FOR SELECT TO authenticated
USING (
  has_role(auth.uid(), 'corretor') AND assignee_id = auth.uid()
);

-- Allow corretors to update marketing tasks assigned to them (to mark as done)
CREATE POLICY "corretor_update_assigned_marketing_tasks" ON public.marketing_tasks
FOR UPDATE TO authenticated
USING (
  has_role(auth.uid(), 'corretor') AND assignee_id = auth.uid()
)
WITH CHECK (
  has_role(auth.uid(), 'corretor') AND assignee_id = auth.uid()
);