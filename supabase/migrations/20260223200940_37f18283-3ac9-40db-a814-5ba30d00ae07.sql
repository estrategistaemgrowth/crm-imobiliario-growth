
-- Meta Campaigns table for synced insights
CREATE TABLE public.meta_campaigns (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  campaign_id text,
  campaign_name text,
  adset_id text,
  adset_name text,
  ad_id text,
  ad_name text,
  spend numeric DEFAULT 0,
  impressions integer DEFAULT 0,
  clicks integer DEFAULT 0,
  leads_count integer DEFAULT 0,
  cost_per_lead numeric DEFAULT 0,
  date_start date,
  date_stop date,
  synced_at timestamptz NOT NULL DEFAULT now(),
  raw_insights jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Unique constraint for upsert
CREATE UNIQUE INDEX idx_meta_campaigns_unique ON public.meta_campaigns (campaign_id, adset_id, ad_id, date_start, date_stop);

ALTER TABLE public.meta_campaigns ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin_all_meta_campaigns" ON public.meta_campaigns FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "marketing_select_meta_campaigns" ON public.meta_campaigns FOR SELECT
  USING (is_marketing_user(auth.uid()));

-- Meta Conversion Log
CREATE TABLE public.meta_conversion_log (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  lead_id uuid REFERENCES public.leads(id),
  event_name text NOT NULL,
  payload jsonb DEFAULT '{}'::jsonb,
  response jsonb DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.meta_conversion_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin_all_meta_conversion_log" ON public.meta_conversion_log FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Trigger for updated_at on meta_campaigns
CREATE TRIGGER update_meta_campaigns_updated_at
  BEFORE UPDATE ON public.meta_campaigns
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();
