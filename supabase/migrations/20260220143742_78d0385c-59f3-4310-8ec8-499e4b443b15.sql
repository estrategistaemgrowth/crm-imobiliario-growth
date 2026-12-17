
-- Allow admins to manage all corretor_presence records
CREATE POLICY "Admins can manage all presence"
ON public.corretor_presence
FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
