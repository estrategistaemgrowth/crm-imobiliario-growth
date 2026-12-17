-- Allow corretores to insert leads (manual lead creation)
CREATE POLICY "Corretores can insert leads"
ON public.leads
FOR INSERT
TO authenticated
WITH CHECK (
  has_role(auth.uid(), 'corretor'::app_role)
  AND (assigned_to = auth.uid() OR assigned_to IS NULL)
);
