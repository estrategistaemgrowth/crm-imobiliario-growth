
-- Recriar a política para garantir WITH CHECK explícito no INSERT/UPDATE
DROP POLICY IF EXISTS admins_all_gp_mappings ON public.greatpages_mappings;

CREATE POLICY admins_all_gp_mappings ON public.greatpages_mappings
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_roles.user_id = auth.uid()
        AND user_roles.role = 'admin'::app_role
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_roles.user_id = auth.uid()
        AND user_roles.role = 'admin'::app_role
    )
  );
