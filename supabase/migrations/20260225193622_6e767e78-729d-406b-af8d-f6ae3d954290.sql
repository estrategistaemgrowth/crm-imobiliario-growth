
-- Table for AI configuration settings (system prompt, tone, rules)
CREATE TABLE public.ai_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text UNIQUE NOT NULL,
  value text NOT NULL DEFAULT '',
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.ai_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage ai_settings"
ON public.ai_settings FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Authenticated can read ai_settings"
ON public.ai_settings FOR SELECT
USING (auth.uid() IS NOT NULL);

-- Seed default values
INSERT INTO public.ai_settings (key, value) VALUES
  ('system_prompt', 'Você é um assistente inteligente de imóveis da Pulse Leads CRM. Sua função é ajudar corretores a encontrar os melhores imóveis para seus clientes.'),
  ('tone', 'Profissional e consultivo, mas amigável. Use linguagem clara e objetiva.'),
  ('rules', 'Ao sugerir imóveis, cite o código entre colchetes [CÓDIGO]. Máximo 3-5 imóveis por sugestão. Considere faixa de preço, região e preferências do cliente. Se não houver imóveis compatíveis, sugira ajustes nos critérios.');

-- Table for knowledge documents metadata
CREATE TABLE public.ai_knowledge_docs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name text NOT NULL,
  storage_path text NOT NULL,
  extracted_text text,
  uploaded_by uuid NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.ai_knowledge_docs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage ai_knowledge_docs"
ON public.ai_knowledge_docs FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Authenticated can read ai_knowledge_docs"
ON public.ai_knowledge_docs FOR SELECT
USING (auth.uid() IS NOT NULL);

-- Storage bucket for knowledge documents
INSERT INTO storage.buckets (id, name, public) VALUES ('ai-knowledge', 'ai-knowledge', false);

CREATE POLICY "Admins can upload ai-knowledge"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'ai-knowledge' AND has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can delete ai-knowledge"
ON storage.objects FOR DELETE
USING (bucket_id = 'ai-knowledge' AND has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Authenticated can read ai-knowledge"
ON storage.objects FOR SELECT
USING (bucket_id = 'ai-knowledge' AND auth.uid() IS NOT NULL);
