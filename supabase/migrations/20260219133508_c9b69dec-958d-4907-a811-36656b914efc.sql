
-- Migration 3: RLS + Políticas + Storage + Funções auxiliares

-- Habilitar RLS em todas as tabelas marketing
ALTER TABLE public.marketing_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_score_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_settings ENABLE ROW LEVEL SECURITY;

-- Função auxiliar: verificar se usuário tem role marketing ou marketing_lead
CREATE OR REPLACE FUNCTION public.is_marketing_user(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role IN ('marketing', 'marketing_lead')
  )
$$;

-- Função auxiliar: verificar se é marketing_lead
CREATE OR REPLACE FUNCTION public.is_marketing_lead_user(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = 'marketing_lead'
  )
$$;

-- Função auxiliar: corretor é dono do card (requester)
CREATE OR REPLACE FUNCTION public.is_card_requester(_card_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.marketing_cards
    WHERE id = _card_id AND requester_id = auth.uid()
  )
$$;

-- ===== RLS: marketing_cards =====
-- Admin: tudo
CREATE POLICY "admin_all_marketing_cards" ON public.marketing_cards
  FOR ALL USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Marketing/marketing_lead: tudo
CREATE POLICY "marketing_all_marketing_cards" ON public.marketing_cards
  FOR ALL USING (is_marketing_user(auth.uid()))
  WITH CHECK (is_marketing_user(auth.uid()));

-- Corretor: inserir com requester = self
CREATE POLICY "corretor_insert_marketing_cards" ON public.marketing_cards
  FOR INSERT WITH CHECK (
    has_role(auth.uid(), 'corretor'::app_role) AND requester_id = auth.uid()
  );

-- Corretor: ver apenas seus próprios cards
CREATE POLICY "corretor_select_own_marketing_cards" ON public.marketing_cards
  FOR SELECT USING (
    has_role(auth.uid(), 'corretor'::app_role) AND requester_id = auth.uid()
  );

-- ===== RLS: marketing_tasks =====
CREATE POLICY "admin_all_marketing_tasks" ON public.marketing_tasks
  FOR ALL USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "marketing_all_marketing_tasks" ON public.marketing_tasks
  FOR ALL USING (is_marketing_user(auth.uid()))
  WITH CHECK (is_marketing_user(auth.uid()));

CREATE POLICY "corretor_select_own_marketing_tasks" ON public.marketing_tasks
  FOR SELECT USING (
    has_role(auth.uid(), 'corretor'::app_role) AND is_card_requester(card_id)
  );

-- ===== RLS: marketing_comments =====
CREATE POLICY "admin_all_marketing_comments" ON public.marketing_comments
  FOR ALL USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "marketing_all_marketing_comments" ON public.marketing_comments
  FOR ALL USING (is_marketing_user(auth.uid()))
  WITH CHECK (is_marketing_user(auth.uid()));

CREATE POLICY "corretor_select_own_marketing_comments" ON public.marketing_comments
  FOR SELECT USING (
    has_role(auth.uid(), 'corretor'::app_role) AND is_card_requester(card_id)
  );

CREATE POLICY "corretor_insert_own_marketing_comments" ON public.marketing_comments
  FOR INSERT WITH CHECK (
    has_role(auth.uid(), 'corretor'::app_role) AND is_card_requester(card_id) AND user_id = auth.uid()
  );

-- ===== RLS: marketing_assets =====
CREATE POLICY "admin_all_marketing_assets" ON public.marketing_assets
  FOR ALL USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "marketing_all_marketing_assets" ON public.marketing_assets
  FOR ALL USING (is_marketing_user(auth.uid()))
  WITH CHECK (is_marketing_user(auth.uid()));

CREATE POLICY "corretor_select_own_marketing_assets" ON public.marketing_assets
  FOR SELECT USING (
    has_role(auth.uid(), 'corretor'::app_role) AND is_card_requester(card_id)
  );

-- ===== RLS: marketing_scores =====
CREATE POLICY "admin_all_marketing_scores" ON public.marketing_scores
  FOR ALL USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "marketing_select_own_marketing_scores" ON public.marketing_scores
  FOR SELECT USING (is_marketing_user(auth.uid()));

CREATE POLICY "marketing_update_own_marketing_scores" ON public.marketing_scores
  FOR UPDATE USING (user_id = auth.uid() AND is_marketing_user(auth.uid()));

CREATE POLICY "marketing_insert_marketing_scores" ON public.marketing_scores
  FOR INSERT WITH CHECK (is_marketing_user(auth.uid()));

-- ===== RLS: marketing_score_events =====
CREATE POLICY "admin_all_marketing_score_events" ON public.marketing_score_events
  FOR ALL USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "marketing_select_own_score_events" ON public.marketing_score_events
  FOR SELECT USING (is_marketing_user(auth.uid()));

CREATE POLICY "marketing_insert_score_events" ON public.marketing_score_events
  FOR INSERT WITH CHECK (is_marketing_user(auth.uid()) OR has_role(auth.uid(), 'admin'::app_role));

-- ===== RLS: marketing_settings =====
CREATE POLICY "admin_all_marketing_settings" ON public.marketing_settings
  FOR ALL USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "marketing_lead_all_marketing_settings" ON public.marketing_settings
  FOR ALL USING (is_marketing_lead_user(auth.uid()))
  WITH CHECK (is_marketing_lead_user(auth.uid()));

CREATE POLICY "marketing_select_marketing_settings" ON public.marketing_settings
  FOR SELECT USING (is_marketing_user(auth.uid()));

CREATE POLICY "all_select_marketing_settings" ON public.marketing_settings
  FOR SELECT USING (auth.uid() IS NOT NULL);

-- ===== Storage RLS: bucket marketing =====
CREATE POLICY "marketing_upload_assets" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'marketing' AND (
      is_marketing_user(auth.uid()) OR
      has_role(auth.uid(), 'admin'::app_role)
    )
  );

CREATE POLICY "marketing_select_assets" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'marketing' AND (
      is_marketing_user(auth.uid()) OR
      has_role(auth.uid(), 'admin'::app_role) OR
      has_role(auth.uid(), 'corretor'::app_role)
    )
  );

CREATE POLICY "marketing_delete_assets" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'marketing' AND (
      is_marketing_user(auth.uid()) OR
      has_role(auth.uid(), 'admin'::app_role)
    )
  );

CREATE POLICY "marketing_update_assets" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'marketing' AND (
      is_marketing_user(auth.uid()) OR
      has_role(auth.uid(), 'admin'::app_role)
    )
  );
