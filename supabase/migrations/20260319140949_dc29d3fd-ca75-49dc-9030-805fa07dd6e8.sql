CREATE POLICY "Marketing can view all roles"
ON public.user_roles FOR SELECT
TO authenticated
USING (is_marketing_user(auth.uid()));