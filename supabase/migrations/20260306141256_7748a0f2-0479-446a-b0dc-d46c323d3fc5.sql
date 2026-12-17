-- Allow corretors to see marketing cards where they are assigned to a task
CREATE POLICY "corretor_select_assigned_marketing_cards" ON public.marketing_cards
FOR SELECT TO authenticated
USING (
  has_role(auth.uid(), 'corretor') AND EXISTS (
    SELECT 1 FROM public.marketing_tasks 
    WHERE marketing_tasks.card_id = marketing_cards.id 
    AND marketing_tasks.assignee_id = auth.uid()
  )
);