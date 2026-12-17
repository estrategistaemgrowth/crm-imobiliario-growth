
-- Tabela de regras de auto-resposta WhatsApp
CREATE TABLE public.whatsapp_auto_replies (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  rule_type text NOT NULL DEFAULT 'welcome', -- 'welcome' | 'keyword'
  trigger_keywords text[] DEFAULT '{}',       -- para type='keyword', palavras que ativam
  reply_message text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  priority integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.whatsapp_auto_replies ENABLE ROW LEVEL SECURITY;

-- Only admins can manage auto-reply rules
CREATE POLICY "admin_all_whatsapp_auto_replies"
  ON public.whatsapp_auto_replies FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- All authenticated users can read active rules (needed by webhook via service key)
CREATE POLICY "authenticated_select_active_auto_replies"
  ON public.whatsapp_auto_replies FOR SELECT
  USING (is_active = true AND auth.uid() IS NOT NULL);

-- Trigger for updated_at
CREATE TRIGGER update_whatsapp_auto_replies_updated_at
  BEFORE UPDATE ON public.whatsapp_auto_replies
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();
