CREATE POLICY "Corretores can update own sales"
ON public.sales
FOR UPDATE
TO authenticated
USING (primary_agent_id = auth.uid() AND has_role(auth.uid(), 'corretor'::app_role))
WITH CHECK (primary_agent_id = auth.uid() AND has_role(auth.uid(), 'corretor'::app_role));