CREATE POLICY "Marketing can view imoview_properties"
ON public.imoview_properties
FOR SELECT
USING (is_marketing_user(auth.uid()));