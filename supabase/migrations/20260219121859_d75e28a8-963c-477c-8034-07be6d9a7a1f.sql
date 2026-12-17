
-- Tabela de categorias de objeções configuráveis pelo admin
CREATE TABLE IF NOT EXISTS public.objection_categories (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  label text NOT NULL,
  description text,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.objection_categories ENABLE ROW LEVEL SECURITY;

-- Admins têm controle total
CREATE POLICY "Admins can manage objection_categories"
  ON public.objection_categories
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Corretores podem ler as categorias ativas
CREATE POLICY "Corretores can read active objection_categories"
  ON public.objection_categories
  FOR SELECT
  USING (active = true);

-- Trigger para updated_at
CREATE TRIGGER update_objection_categories_updated_at
  BEFORE UPDATE ON public.objection_categories
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Tabela de configurações de notificação persistente
CREATE TABLE IF NOT EXISTS public.notification_settings (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  key text NOT NULL UNIQUE,
  value jsonb NOT NULL DEFAULT '{}',
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.notification_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage notification_settings"
  ON public.notification_settings
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Inserir configurações padrão
INSERT INTO public.notification_settings (key, value) VALUES
  ('alerts', '{"highCPL": true, "lowSLA": true, "noFirstContact": true, "stuckLeads": false, "cplThreshold": 80, "slaThreshold": 20}')
ON CONFLICT (key) DO NOTHING;

-- Tabela de configurações de gamificação
CREATE TABLE IF NOT EXISTS public.gamification_settings (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  key text NOT NULL UNIQUE,
  value jsonb NOT NULL DEFAULT '{}',
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.gamification_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage gamification_settings"
  ON public.gamification_settings
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Corretores can read gamification_settings"
  ON public.gamification_settings
  FOR SELECT
  USING (true);

-- Inserir configurações padrão de pontos por tarefa
INSERT INTO public.gamification_settings (key, value) VALUES
  ('task_points', '{"FIRST_MESSAGE_SENT": 10, "FOLLOWUP_SCHEDULED": 8, "OBJECTION_LOGGED": 15, "VISIT_SCHEDULED": 20, "FOLLOWUP_DONE": 12}'),
  ('quota', '{"base_limit": 10, "bonus_limit_d0": 5, "min_completion_pct": 50}'),
  ('levels', '[{"level": 1, "name": "Iniciante", "min_points": 0}, {"level": 2, "name": "Bronze", "min_points": 250}, {"level": 3, "name": "Prata", "min_points": 800}, {"level": 4, "name": "Ouro", "min_points": 2000}, {"level": 5, "name": "Platina", "min_points": 5000}, {"level": 6, "name": "Diamante", "min_points": 10000}]')
ON CONFLICT (key) DO NOTHING;

-- Inserir objeções padrão
INSERT INTO public.objection_categories (label, description, sort_order) VALUES
  ('Preço alto', 'Lead considera o imóvel caro demais para o seu perfil', 1),
  ('Localização', 'Região do imóvel não atende às expectativas do lead', 2),
  ('Financiamento negado', 'Lead não conseguiu aprovação de crédito', 3),
  ('Área pequena', 'Metragem do imóvel não atende à necessidade', 4),
  ('Sem urgência', 'Lead não tem pressa para fechar negócio', 5),
  ('Comparando concorrentes', 'Lead está avaliando outras opções', 6),
  ('Sem renda comprovada', 'Lead não tem documentação para financiamento', 7),
  ('Mudou de ideia', 'Lead desistiu da compra por motivos pessoais', 8)
ON CONFLICT DO NOTHING;
