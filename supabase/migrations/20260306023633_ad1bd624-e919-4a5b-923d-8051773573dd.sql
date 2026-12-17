
-- Table for campaign keyword matching rules
CREATE TABLE public.whatsapp_campaign_tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL,
  match_keywords text[] NOT NULL DEFAULT '{}',
  match_mode text NOT NULL DEFAULT 'contains_any',
  campaign_name text,
  ad_name text,
  is_active boolean NOT NULL DEFAULT true,
  priority integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- RLS
ALTER TABLE public.whatsapp_campaign_tags ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin_all_whatsapp_campaign_tags"
  ON public.whatsapp_campaign_tags FOR ALL
  USING (has_role(auth.uid(), 'admin'))
  WITH CHECK (has_role(auth.uid(), 'admin'));

CREATE POLICY "authenticated_select_active_campaign_tags"
  ON public.whatsapp_campaign_tags FOR SELECT
  USING (is_active = true AND auth.uid() IS NOT NULL);

-- Updated_at trigger
CREATE TRIGGER update_whatsapp_campaign_tags_updated_at
  BEFORE UPDATE ON public.whatsapp_campaign_tags
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
