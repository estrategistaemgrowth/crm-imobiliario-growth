
-- =============================================
-- FASE 1: Tabelas WhatsApp + alterações em leads
-- =============================================

-- 1) whatsapp_instances
CREATE TABLE public.whatsapp_instances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instance_name text NOT NULL UNIQUE,
  evolution_base_url text NOT NULL,
  evolution_api_key text NOT NULL,
  status text NOT NULL DEFAULT 'disconnected',
  owner_jid text,
  profile_name text,
  profile_picture_url text,
  connection_state text,
  last_seen_at timestamptz,
  webhook_url text,
  webhook_enabled boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.whatsapp_instances ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin_all_whatsapp_instances" ON public.whatsapp_instances
  FOR ALL USING (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER update_whatsapp_instances_updated_at
  BEFORE UPDATE ON public.whatsapp_instances
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2) whatsapp_messages
CREATE TABLE public.whatsapp_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instance_name text NOT NULL,
  message_id text NOT NULL,
  remote_jid text NOT NULL,
  phone text,
  push_name text,
  from_me boolean NOT NULL DEFAULT false,
  message_type text,
  message_text text,
  message_timestamp timestamptz,
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  processed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (instance_name, message_id)
);

CREATE INDEX idx_whatsapp_messages_remote_jid ON public.whatsapp_messages(remote_jid);
CREATE INDEX idx_whatsapp_messages_lead_id ON public.whatsapp_messages(lead_id);
CREATE INDEX idx_whatsapp_messages_timestamp ON public.whatsapp_messages(message_timestamp DESC);

ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin_all_whatsapp_messages" ON public.whatsapp_messages
  FOR ALL USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "corretor_select_own_whatsapp_messages" ON public.whatsapp_messages
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = whatsapp_messages.lead_id AND l.assigned_to = auth.uid()
    )
  );

-- 3) whatsapp_conversations
CREATE TABLE public.whatsapp_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instance_name text NOT NULL,
  remote_jid text NOT NULL,
  phone text,
  push_name text,
  first_inbound_at timestamptz,
  last_message_at timestamptz,
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  tags text[] NOT NULL DEFAULT '{}',
  source_context jsonb,
  status text NOT NULL DEFAULT 'novo',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (instance_name, remote_jid)
);

ALTER TABLE public.whatsapp_conversations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin_all_whatsapp_conversations" ON public.whatsapp_conversations
  FOR ALL USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "corretor_select_own_whatsapp_conversations" ON public.whatsapp_conversations
  FOR SELECT USING (assigned_to = auth.uid());

CREATE TRIGGER update_whatsapp_conversations_updated_at
  BEFORE UPDATE ON public.whatsapp_conversations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 4) whatsapp_tag_rules
CREATE TABLE public.whatsapp_tag_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_name text NOT NULL,
  priority integer NOT NULL DEFAULT 100,
  contains_any text[] NOT NULL,
  add_tags text[] NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.whatsapp_tag_rules ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin_all_whatsapp_tag_rules" ON public.whatsapp_tag_rules
  FOR ALL USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "authenticated_select_active_tag_rules" ON public.whatsapp_tag_rules
  FOR SELECT USING (is_active = true AND auth.uid() IS NOT NULL);

-- 5) Colunas adicionais na tabela leads
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS source_channel text,
  ADD COLUMN IF NOT EXISTS whatsapp_remote_jid text,
  ADD COLUMN IF NOT EXISTS whatsapp_instance text,
  ADD COLUMN IF NOT EXISTS first_message text,
  ADD COLUMN IF NOT EXISTS lead_tags text[] DEFAULT '{}';

-- 6) Habilitar realtime para whatsapp_instances
ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_instances;

-- 7) Inserir regras de tag padrão
INSERT INTO public.whatsapp_tag_rules (rule_name, priority, contains_any, add_tags) VALUES
  ('Apartamento', 10, ARRAY['apartamento','apto','ap'], ARRAY['apartamento']),
  ('Casa', 10, ARRAY['casa','sobrado'], ARRAY['casa']),
  ('Investidor', 20, ARRAY['investir','investimento','investidor'], ARRAY['investidor']),
  ('Locação', 20, ARRAY['aluguel','locação','locacao','alugar'], ARRAY['locacao']),
  ('Financiamento', 20, ARRAY['financiamento','financiar','parcela','parcelamento'], ARRAY['financiamento']),
  ('Terreno', 10, ARRAY['terreno','lote','loteamento'], ARRAY['terreno']),
  ('Comercial', 10, ARRAY['sala comercial','loja','ponto comercial','galpão','galpao'], ARRAY['comercial']);
