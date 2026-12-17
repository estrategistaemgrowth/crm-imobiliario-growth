
-- Tabela de mapeamentos GreatPages → imóvel/campanha
CREATE TABLE public.greatpages_mappings (
  id          UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  label       TEXT        NOT NULL,              -- nome amigável ex: "LP Apto Vista Mar"
  page_id     TEXT        ,                      -- Id_da_pagina enviado pelo GP
  url_pattern TEXT        ,                      -- trecho da URL da LP
  property_code TEXT      ,                      -- código do imóvel a injetar
  campaign    TEXT        ,                      -- campanha a injetar
  source      TEXT        NOT NULL DEFAULT 'landing_page',
  active      BOOLEAN     NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.greatpages_mappings ENABLE ROW LEVEL SECURITY;

-- Somente admins gerenciam mapeamentos
CREATE POLICY "admins_all_gp_mappings"
  ON public.greatpages_mappings
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = auth.uid() AND role = 'admin'
    )
  );

-- Webhook / edge function pode ler (service role ignora RLS automaticamente)

CREATE OR REPLACE FUNCTION public.update_updated_at_gp_mappings()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_gp_mappings_updated_at
  BEFORE UPDATE ON public.greatpages_mappings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_gp_mappings();
