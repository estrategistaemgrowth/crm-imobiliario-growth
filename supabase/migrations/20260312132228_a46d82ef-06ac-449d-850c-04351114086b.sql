
-- Add UPDATE policy for corretores on their own marketing cards (as requester)
CREATE POLICY corretor_update_own_marketing_cards ON public.marketing_cards
  FOR UPDATE TO authenticated
  USING (has_role(auth.uid(), 'corretor'::app_role) AND requester_id = auth.uid())
  WITH CHECK (has_role(auth.uid(), 'corretor'::app_role) AND requester_id = auth.uid());
