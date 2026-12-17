
-- Tabela de cache de imóveis do Imoview
CREATE TABLE public.imoview_properties (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  imoview_code text NOT NULL UNIQUE,
  property_type text,
  transaction_type text,
  address text,
  neighborhood text,
  city text,
  state text,
  price numeric,
  area numeric,
  bedrooms integer,
  bathrooms integer,
  parking_spots integer,
  photos jsonb DEFAULT '[]'::jsonb,
  details jsonb DEFAULT '{}'::jsonb,
  synced_at timestamp with time zone NOT NULL DEFAULT now(),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.imoview_properties ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage imoview_properties"
  ON public.imoview_properties FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Corretores can view imoview_properties"
  ON public.imoview_properties FOR SELECT
  USING (has_role(auth.uid(), 'corretor'::app_role));

-- Tabela de mapeamento de IDs entre sistema e Imoview
CREATE TABLE public.imoview_sync_map (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  entity_type text NOT NULL, -- 'lead', 'atendimento', 'atividade'
  local_id uuid NOT NULL,
  imoview_id text NOT NULL,
  synced_at timestamp with time zone NOT NULL DEFAULT now(),
  metadata jsonb DEFAULT '{}'::jsonb,
  UNIQUE(entity_type, local_id)
);

ALTER TABLE public.imoview_sync_map ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage imoview_sync_map"
  ON public.imoview_sync_map FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Corretores can view imoview_sync_map"
  ON public.imoview_sync_map FOR SELECT
  USING (has_role(auth.uid(), 'corretor'::app_role));

-- Triggers para updated_at
CREATE TRIGGER update_imoview_properties_updated_at
  BEFORE UPDATE ON public.imoview_properties
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
