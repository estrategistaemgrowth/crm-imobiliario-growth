CREATE POLICY "marketing_select_marketing_profiles" ON public.profiles FOR SELECT TO authenticated USING (
  is_marketing_user(auth.uid()) AND is_marketing_user(id)
);

CREATE POLICY "corretor_select_marketing_profiles" ON public.profiles FOR SELECT TO authenticated USING (
  has_role(auth.uid(), 'corretor') AND is_marketing_user(id)
);